/**
 * Platform-routed reel attach hook — schedules network lock, then ios/android/web attach.
 */

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type Hls from 'hls.js';

import { captureException } from '@/shared/config/sentry';

import { applyInlineVideoAttributes } from '../inlineVideo';
import { startAndroidReelAttach } from './android/attach';
import type { ReelAttachHandle, ReelFailReason } from './attachContract';
import { startIosReelAttach } from './ios/attach';
import { beginActiveReelAttach, endActiveReelAttach, scheduleNeighborReelAttach } from './networkLock';
import { bindReelHls } from './ownerGate';
import { getReelPlaybackPlatform } from './platform';
import { resolveReelPlaybackSource } from './source';
import type { ReelAttachRole, ReelPlaybackSource } from './types';
import { hardResetVideo } from './videoReset';
import { startWebReelAttach } from './web/attach';

type Options = {
  enabled?: boolean | undefined;
  role?: ReelAttachRole | undefined;
};

/**
 * `token` re-runs the attach effect. `resetBudget` marks a fresh retry budget (manual Retry /
 * promote re-attach) vs an automatic retry that spends one. The count itself lives in a ref so
 * resetting it on first frame never re-runs (tears down) the attach.
 */
type RetryState = { token: number; resetBudget: boolean };

/** Seconds of real playback past a mid-play resume before the retry budget refills. */
const BUDGET_RESET_AFTER_RESUME_S = 5;

/** Network Information API: Android WebView only. */
function connectionType(): string | null {
  const { connection } = navigator as Navigator & { connection?: { effectiveType?: string } };
  return connection?.effectiveType ?? null;
}

export function useReelAttach(
  videoRef: RefObject<HTMLVideoElement | null>,
  playback: ReelPlaybackSource | null | undefined,
  options: Options = {}
) {
  const { enabled = true, role = 'active' } = options;
  const hlsRef = useRef<Hls | null>(null);
  const handleRef = useRef<ReelAttachHandle | null>(null);
  const roleRef = useRef(role);
  const resumeTimeRef = useRef<number | null>(null);
  const sourceKeyRef = useRef<string | null>(null);
  /** Re-attach attempts spent on the current source since its last first frame. */
  const attemptRef = useRef(0);
  const [failed, setFailed] = useState(false);
  /** Current attach produced media (reset at each attach start). */
  const [attachReady, setAttachReady] = useState(false);
  const [retryState, setRetryState] = useState<RetryState>({ token: 0, resetBudget: true });
  const [readyToken, setReadyToken] = useState(0);
  const [seenRole, setSeenRole] = useState(role);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  const { url: sourceUrl, mode } = resolveReelPlaybackSource(playback);
  const sourceKey = sourceUrl && mode ? `${mode}:${sourceUrl}` : null;

  // Promotion next → active: a neighbor that failed in the background, or never got media
  // (still queued / still loading with no watchdog), re-attaches as active — hold + watchdog
  // + fresh budget. Render-time adjust (not an effect) per react-hooks/set-state-in-effect.
  if (seenRole !== role) {
    setSeenRole(role);
    if (role === 'active' && enabled && sourceKey && (failed || !attachReady)) {
      setFailed(false);
      setRetryState((prev) => ({ token: prev.token + 1, resetBudget: true }));
    }
  }

  const destroyMedia = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      bindReelHls(video, null);
      hardResetVideo(video);
    }
    hlsRef.current = null;
  }, [videoRef]);

  /** Manual Retry — full budget again. */
  const retry = useCallback(() => {
    setFailed(false);
    setRetryState((prev) => ({ token: prev.token + 1, resetBudget: true }));
  }, []);

  // Attach / detach for the player window.
  useEffect(() => {
    if (!enabled || !sourceUrl || !mode || !sourceKey) {
      handleRef.current?.dispose();
      handleRef.current = null;
      destroyMedia();
      sourceKeyRef.current = null;
      return undefined;
    }

    const previousKey = sourceKeyRef.current;
    if (previousKey && previousKey !== sourceKey) {
      const video = videoRef.current;
      const upgradingToHls = previousKey.startsWith('progressive:') && mode === 'hls';
      if (upgradingToHls && video && Number.isFinite(video.currentTime)) {
        resumeTimeRef.current = video.currentTime;
      }
    }
    sourceKeyRef.current = sourceKey;
    // New / re-entered source, manual Retry or promote re-attach → full budget; auto retry keeps count.
    if (previousKey !== sourceKey || retryState.resetBudget) attemptRef.current = 0;

    let cancelled = false;
    let holdingActive = false;
    let cancelNeighbor = () => {};
    let attachRaf = 0;
    let removeBudgetReset = () => {};

    const takeHold = () => {
      if (holdingActive || roleRef.current !== 'active') return;
      holdingActive = true;
      beginActiveReelAttach();
    };

    // Cleanup → next run's takeHold happen in one passive-effects flush, so the neighbor
    // flush (microtask) still sees the hold on retry; only ready / final fail release it early.
    const releaseHold = () => {
      if (!holdingActive) return;
      holdingActive = false;
      endActiveReelAttach();
    };

    const applyResume = (video: HTMLVideoElement) => {
      const time = resumeTimeRef.current;
      resumeTimeRef.current = null;
      if (time == null || !Number.isFinite(time) || time <= 0.25) return;
      const seek = () => {
        try {
          video.currentTime = time;
        } catch {
          // Ignore.
        }
      };
      if (video.readyState >= 1) seek();
      else video.addEventListener('loadedmetadata', seek, { once: true });
    };

    const reportFailure = (video: HTMLVideoElement, reason: ReelFailReason) => {
      // Only what the user actually sees fail: a background neighbor error is re-attached on promote.
      if (roleRef.current !== 'active') return;
      captureException(new Error(`Reel playback failed (${reason})`), {
        reason,
        platform: getReelPlaybackPlatform(),
        mode,
        role: roleRef.current,
        attempt: attemptRef.current,
        mediaErrorCode: video.error?.code ?? null,
        mediaErrorMessage: video.error?.message || null,
        readyState: video.readyState,
        networkState: video.networkState,
        currentTime: Number.isFinite(video.currentTime) ? video.currentTime : null,
        online: navigator.onLine,
        connection: connectionType(),
        url: sourceUrl,
      });
    };

    /**
     * Give a later mid-play blip the full soft-retry budget again — but only after genuine
     * playback. A normal start resets on first frame; a mid-play recovery resets once it plays
     * {@link BUDGET_RESET_AFTER_RESUME_S}s past the resume point, so a segment that always fails
     * still ends in "Couldn't play" instead of looping retries forever.
     */
    const resetBudgetAfterRealPlayback = (video: HTMLVideoElement, resumeAt: number | null) => {
      removeBudgetReset();
      if (resumeAt == null || resumeAt <= 0.25) {
        attemptRef.current = 0;
        return;
      }
      const onTime = () => {
        if (video.currentTime < resumeAt + BUDGET_RESET_AFTER_RESUME_S) return;
        attemptRef.current = 0;
        removeBudgetReset();
      };
      video.addEventListener('timeupdate', onTime);
      removeBudgetReset = () => {
        video.removeEventListener('timeupdate', onTime);
        removeBudgetReset = () => {};
      };
    };

    const runAttach = () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video) {
        releaseHold();
        return;
      }

      takeHold();
      applyInlineVideoAttributes(video);
      // Captured before markReady → applyResume consumes it: non-null = mid-play recovery attach.
      const resumeAt = resumeTimeRef.current;
      setFailed(false);
      setAttachReady(false);
      handleRef.current?.dispose();
      handleRef.current = null;

      const platform = getReelPlaybackPlatform();
      const start =
        platform === 'ios' ? startIosReelAttach : platform === 'android' ? startAndroidReelAttach : startWebReelAttach;

      handleRef.current = start({
        video,
        url: sourceUrl,
        mode,
        role: roleRef.current,
        attempt: () => attemptRef.current,
        cancelled: () => cancelled,
        onReady: () => {
          if (cancelled) return;
          resetBudgetAfterRealPlayback(video, resumeAt);
          setAttachReady(true);
          setReadyToken((n) => n + 1);
          releaseHold();
        },
        onError: (reason) => {
          if (cancelled) return;
          reportFailure(video, reason);
          setFailed(true);
          releaseHold();
          handleRef.current?.dispose();
          handleRef.current = null;
          destroyMedia();
        },
        onRetry: () => {
          if (cancelled) return;
          // Mid-play recovery resumes where it died (no-op before the first frame).
          if (Number.isFinite(video.currentTime) && video.currentTime > 0.25) {
            resumeTimeRef.current = video.currentTime;
          }
          attemptRef.current += 1;
          setRetryState((prev) => ({ token: prev.token + 1, resetBudget: false }));
        },
        applyResume,
        bindHls: (hls) => {
          hlsRef.current = hls;
          bindReelHls(video, hls);
        },
      });
    };

    const scheduleAttach = () => {
      attachRaf = requestAnimationFrame(runAttach);
    };

    if (roleRef.current === 'active') {
      takeHold();
      scheduleAttach();
    } else {
      cancelNeighbor = scheduleNeighborReelAttach(scheduleAttach);
    }

    return () => {
      cancelled = true;
      cancelNeighbor();
      cancelAnimationFrame(attachRaf);
      removeBudgetReset();
      releaseHold();
      handleRef.current?.dispose();
      handleRef.current = null;
      destroyMedia();
    };
  }, [videoRef, sourceUrl, mode, sourceKey, enabled, retryState, destroyMedia]);

  // Promote a ready neighbor in place (hls.js buffer / startLoad) — only on a real next→active
  // flip, never when an attach that started active becomes ready. Not-ready / failed neighbors
  // re-attach above instead.
  const prevRoleRef = useRef(role);
  useEffect(() => {
    const prevRole = prevRoleRef.current;
    prevRoleRef.current = role;
    if (!enabled || role !== 'active' || prevRole === 'active' || !attachReady) return;
    handleRef.current?.onPromote(role);
  }, [role, enabled, attachReady]);

  return { sourceUrl, useHls: mode === 'hls', mode, failed, retry, readyToken };
}
