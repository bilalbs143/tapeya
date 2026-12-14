import { type RefObject, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import type { AdSurface, PostSponsorship } from '../model/schemas';
import { enqueueAdEvent } from './adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from './adMetricsSession';
import { buildAdEvent } from './buildAdEvent';

const VIEW_MIN_WATCHED_MS = 3000;
const VIEW_MIN_COMPLETION = 0.25;
/** Ignore sub-500ms teardowns (React StrictMode remount). */
const NOT_STARTED_MIN_WALL_MS = 500;

/** Per wall-mount airing id — survives repeated creatives across VOD pages. */
let wallMetricsOccurrenceSeq = 0;

export type AdStartupOutcome = 'played' | 'not_started' | 'failed';

type UseAdWallMetricsArgs = {
  sponsorship: PostSponsorship;
  surface: AdSurface;
  takeId?: number | undefined;
  baseMeta?: Record<string, unknown> | undefined;
  isVideo: boolean;
  failed: boolean;
  playbackMode?: string | null | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
};

export type UseAdWallMetricsResult = {
  onPlaying: () => void;
  trackComplete: () => void;
  trackSkip: () => void;
  /** Synchronous failed outcome — call before tearing down the wall. */
  trackFailed: () => void;
  timeToFirstFrameMs: number | null;
};

function playbackProgress(video: HTMLVideoElement | null): { watchedMs: number; completionRate: number } {
  if (!video) return { watchedMs: 0, completionRate: 0 };
  const watchedMs = (video.currentTime || 0) * 1000;
  const { duration } = video;
  const completionRate = Number.isFinite(duration) && duration > 0 ? Math.min(1, video.currentTime / duration) : 0;
  return { watchedMs, completionRate };
}

/**
 * Shared wall metrics: impression on mount, one first_frame outcome, watched-time view,
 * deduped complete/skip.
 */
export function useAdWallMetrics({
  sponsorship,
  surface,
  takeId,
  baseMeta,
  isVideo,
  failed,
  playbackMode,
  videoRef,
}: UseAdWallMetricsArgs): UseAdWallMetricsResult {
  const [wallShownAt] = useState(() => performance.now());
  const [mountOccurrence] = useState(() => ++wallMetricsOccurrenceSeq);
  // Live takes are scoped by takeId (StrictMode-safe). VOD needs a per-mount airing id.
  const occurrence = takeId != null ? undefined : mountOccurrence;
  const [timeToFirstFrameMs, setTimeToFirstFrameMs] = useState<number | null>(null);
  const startupSentRef = useRef(!isVideo);
  const ctxRef = useRef({ sponsorship, surface, takeId, occurrence, baseMeta, playbackMode });

  useEffect(() => {
    ctxRef.current = { sponsorship, surface, takeId, occurrence, baseMeta, playbackMode };
  }, [baseMeta, occurrence, playbackMode, sponsorship, surface, takeId]);

  const sendStartup = useCallback((outcome: AdStartupOutcome, timingMs: number) => {
    if (startupSentRef.current) return;
    const ctx = ctxRef.current;
    if (hasTrackedAdMetric(ctx.surface, ctx.sponsorship.creativeId, 'first_frame', ctx.takeId, ctx.occurrence)) {
      startupSentRef.current = true;
      return;
    }
    markAdMetric(ctx.surface, ctx.sponsorship.creativeId, 'first_frame', ctx.takeId, ctx.occurrence);
    startupSentRef.current = true;
    const meta: Record<string, unknown> = {
      ...ctx.baseMeta,
      outcome,
      playback_mode: ctx.playbackMode ?? null,
    };
    if (outcome === 'played') meta.time_to_first_frame_ms = timingMs;
    else meta.time_on_wall_ms = timingMs;
    enqueueAdEvent(buildAdEvent(ctx.sponsorship, ctx.surface, 'first_frame', { takeId: ctx.takeId, meta }));
  }, []);

  // Impression when the wall mounts.
  useEffect(() => {
    if (hasTrackedAdMetric(surface, sponsorship.creativeId, 'impression', takeId, occurrence)) return;
    markAdMetric(surface, sponsorship.creativeId, 'impression', takeId, occurrence);
    enqueueAdEvent(
      buildAdEvent(sponsorship, surface, 'impression', {
        takeId,
        meta: { ...baseMeta },
      })
    );
  }, [baseMeta, occurrence, sponsorship, surface, takeId]);

  // Failed airing → one startup outcome (also covered by trackFailed for sync teardown).
  useEffect(() => {
    if (!isVideo || !failed || startupSentRef.current) return;
    sendStartup('failed', Math.max(0, Math.round(performance.now() - wallShownAt)));
  }, [failed, isVideo, sendStartup, wallShownAt]);

  // Unmount without start → not_started (ops end or viewer leave).
  const reportNotStartedOnUnmount = useEffectEvent(() => {
    if (startupSentRef.current) return;
    const onWallMs = Math.max(0, Math.round(performance.now() - wallShownAt));
    if (onWallMs < NOT_STARTED_MIN_WALL_MS) return;
    sendStartup('not_started', onWallMs);
  });

  useEffect(() => {
    if (!isVideo) return undefined;
    return () => {
      reportNotStartedOnUnmount();
    };
  }, [isVideo]);

  const onPlaying = useCallback(() => {
    if (startupSentRef.current) return;
    const ms = Math.max(0, Math.round(performance.now() - wallShownAt));
    setTimeToFirstFrameMs(ms);
    sendStartup('played', ms);
  }, [sendStartup, wallShownAt]);

  const trackFailed = useCallback(() => {
    sendStartup('failed', Math.max(0, Math.round(performance.now() - wallShownAt)));
  }, [sendStartup, wallShownAt]);

  // View after real watched progress (not wall-mount clock).
  useEffect(() => {
    if (!isVideo || failed) return undefined;
    const creativeId = sponsorship.creativeId;
    if (hasTrackedAdMetric(surface, creativeId, 'view', takeId, occurrence)) return undefined;

    const el = videoRef.current;
    if (!el) return undefined;

    function maybeView() {
      if (hasTrackedAdMetric(surface, creativeId, 'view', takeId, occurrence)) return;
      const { watchedMs, completionRate } = playbackProgress(el);
      if (watchedMs < VIEW_MIN_WATCHED_MS && completionRate < VIEW_MIN_COMPLETION) return;
      markAdMetric(surface, creativeId, 'view', takeId, occurrence);
      enqueueAdEvent(
        buildAdEvent(sponsorship, surface, 'view', {
          takeId,
          watchedMs,
          completionRate,
          meta: {
            ...baseMeta,
            ...(timeToFirstFrameMs != null ? { time_to_first_frame_ms: timeToFirstFrameMs } : {}),
          },
        })
      );
    }

    el.addEventListener('timeupdate', maybeView);
    return () => el.removeEventListener('timeupdate', maybeView);
  }, [baseMeta, failed, isVideo, occurrence, sponsorship, surface, takeId, timeToFirstFrameMs, videoRef]);

  const trackComplete = useCallback(() => {
    const ctx = ctxRef.current;
    if (hasTrackedAdMetric(ctx.surface, ctx.sponsorship.creativeId, 'complete', ctx.takeId, ctx.occurrence)) return;
    markAdMetric(ctx.surface, ctx.sponsorship.creativeId, 'complete', ctx.takeId, ctx.occurrence);
    const { watchedMs, completionRate } = playbackProgress(videoRef.current);
    enqueueAdEvent(
      buildAdEvent(ctx.sponsorship, ctx.surface, 'complete', {
        takeId: ctx.takeId,
        watchedMs,
        completionRate: completionRate || 1,
        meta: { ...ctx.baseMeta },
      })
    );
  }, [videoRef]);

  const trackSkip = useCallback(() => {
    const ctx = ctxRef.current;
    if (hasTrackedAdMetric(ctx.surface, ctx.sponsorship.creativeId, 'skip', ctx.takeId, ctx.occurrence)) return;
    markAdMetric(ctx.surface, ctx.sponsorship.creativeId, 'skip', ctx.takeId, ctx.occurrence);
    const { watchedMs, completionRate } = playbackProgress(videoRef.current);
    enqueueAdEvent(
      buildAdEvent(ctx.sponsorship, ctx.surface, 'skip', {
        takeId: ctx.takeId,
        watchedMs,
        completionRate,
        meta: { ...ctx.baseMeta },
      })
    );
  }, [videoRef]);

  return { onPlaying, trackComplete, trackSkip, trackFailed, timeToFirstFrameMs };
}
