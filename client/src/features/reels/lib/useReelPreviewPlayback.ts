import { type RefObject, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { captureException } from '@/shared/config/sentry';

import { applyInlineVideoAttributes, setReelVideoMuted } from './inlineVideo';
import { reelVideoExtension } from './reelVideoFormats';

/** No decoded frame by this point → the phone can't play the file; show the failure panel. */
export const REEL_PREVIEW_STALL_MS = 6_000;

/** While the preview is on screen but paused, ask `play()` again this often. */
const REEL_PREVIEW_RETRY_MS = 500;

/** Readiness milestones worth an immediate `play()` instead of waiting for the next retry tick. */
const READY_EVENTS = ['loadedmetadata', 'loadeddata', 'canplay'] as const;

/** `failed`: no frame could be decoded (a codec the WebView can't play, or an unreadable file). */
export type ReelPreviewIssue = 'failed';

type Options = {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Object URL of the picked file. A new URL means a new (keyed) `<video>`. */
  url: string | null;
  /** True while the Preview step is on screen. */
  active: boolean;
  /** The picked file. Only read for Sentry context. */
  file: File | null;
};

/**
 * Plays the picked reel muted and looping for as long as the Preview step is on screen.
 *
 * 1. **Keep playing.** Ask `play()` straight away, on readiness events, after any pause we didn't
 *    cause, when the app returns to the foreground, and every {@link REEL_PREVIEW_RETRY_MS} while paused.
 * 2. **Fail.** On a media error, or if no frame has decoded after {@link REEL_PREVIEW_STALL_MS},
 *    stop and return `issue: 'failed'`. Posting still works: the server re-encodes.
 * 3. **Diagnose.** If a frame decoded but playback never started, keep trying and send
 *    the `play()` rejection to Sentry once.
 */
export function useReelPreviewPlayback({ videoRef, url, active, file }: Options) {
  // Remembered per URL, so picking a new file clears the failure without an extra effect.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const issue: ReelPreviewIssue | null = url !== null && failedUrl === url ? 'failed' : null;

  // Try Again bumps this to re-arm failure detection for the same file.
  const [attempt, setAttempt] = useState(0);

  // At most one Sentry report per problem per file, even if the user goes Details → Preview again.
  const reportedRef = useRef(new Set<string>());
  const reportOnce = useEffectEvent((key: string, message: string, context: Record<string, unknown>) => {
    if (reportedRef.current.has(key)) return;
    reportedRef.current.add(key);
    captureException(new Error(message), {
      ...context,
      attempt,
      mime: file?.type || null,
      extension: reelVideoExtension(file?.name),
      sizeBytes: file?.size ?? null,
    });
  });

  // Pause when the preview leaves. This is a separate effect so a Try Again re-arm
  // doesn't pause the play() its own tap just started.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url || !active) return undefined;
    return () => video.pause();
  }, [active, url, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url || !active) return undefined;

    applyInlineVideoAttributes(video);
    setReelVideoMuted(video, true);

    let started = false;
    let failed = false;
    let lastPlayError: string | null = null;

    const keepPlaying = () => {
      if (failed || !video.paused) return;
      video.play().catch((err: unknown) => {
        lastPlayError = describeError(err);
      });
    };

    const fail = (reason: 'media_error' | 'no_frame_timeout') => {
      if (started || failed) return;
      failed = true;
      setFailedUrl(url);
      reportOnce(`failed:${url}`, 'Reel preview could not decode the picked video', {
        reason,
        ...describeVideo(video),
        lastPlayError,
      });
    };

    const onPlaying = () => {
      started = true;
      setFailedUrl((prev) => (prev === url ? null : prev));
    };

    const onStallCheck = () => {
      if (started) return;
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        fail('no_frame_timeout');
        return;
      }
      reportOnce(`autoplay:${url}`, 'Reel preview autoplay did not start', {
        ...describeVideo(video),
        visibility: document.visibilityState,
        lastPlayError,
      });
    };

    const onVisibilityChange = () => {
      if (!document.hidden) keepPlaying();
    };

    // The preview's own pause on leave runs after these listeners are removed,
    // so `pause` here only means something else paused it.
    const unlisten = [
      ...READY_EVENTS.map((name) => listen(video, name, keepPlaying)),
      listen(video, 'pause', keepPlaying),
      listen(video, 'playing', onPlaying),
      listen(video, 'error', () => fail('media_error')),
      listen(document, 'visibilitychange', onVisibilityChange),
    ];
    const stallTimer = window.setTimeout(onStallCheck, REEL_PREVIEW_STALL_MS);
    const retryTimer = window.setInterval(keepPlaying, REEL_PREVIEW_RETRY_MS);

    if (video.error) fail('media_error');
    else keepPlaying();

    return () => {
      window.clearTimeout(stallTimer);
      window.clearInterval(retryTimer);
      for (const stop of unlisten) stop();
    };
  }, [active, attempt, url, videoRef]);

  /**
   * Try Again on the failure panel. `play()` runs inside the tap so it counts as a user gesture;
   * the attempt bump re-arms failure detection. The panel stays until playback actually starts.
   */
  const retryFromTap = useCallback(() => {
    const video = videoRef.current;
    if (!video || !url) return;
    if (video.error || video.readyState === HTMLMediaElement.HAVE_NOTHING) video.load();
    video.play().catch(() => {
      /* The re-armed effect decides the outcome. */
    });
    setAttempt((n) => n + 1);
  }, [url, videoRef]);

  return { issue, retryFromTap };
}

function listen(target: EventTarget, type: string, handler: () => void): () => void {
  target.addEventListener(type, handler);
  return () => target.removeEventListener(type, handler);
}

function describeError(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

function describeVideo(video: HTMLVideoElement) {
  return {
    readyState: video.readyState,
    networkState: video.networkState,
    paused: video.paused,
    muted: video.muted,
    mediaErrorCode: video.error?.code ?? null,
    mediaErrorMessage: video.error?.message || null,
  };
}
