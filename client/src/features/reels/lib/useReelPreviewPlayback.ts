import { type RefObject, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { captureException } from '@/shared/config/sentry';

import { applyInlineVideoAttributes, setReelVideoMuted } from './inlineVideo';
import { reelVideoExtension } from './reelVideoFormats';

/** How long the preview may sit without a decoded frame before we surface a failure. */
export const REEL_PREVIEW_STALL_MS = 6_000;

/** While a frame exists but playback is paused, keep asking `play()` this often. */
const REEL_PREVIEW_RETRY_MS = 500;

/**
 * - `failed`: no frame could be decoded (codec the WebView can't play, unreadable file).
 */
export type ReelPreviewIssue = 'failed';

type Options = {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Object URL of the picked file; a new URL means a new `<video>` (keyed). */
  url: string | null;
  /** Only drive playback while the preview step is on screen. */
  active: boolean;
  file: File | null;
};

/**
 * Local-file preview playback for create reel.
 *
 * Muted autoplay is expected (no tap-to-play). WebViews can lag on picked files, so we call
 * `play()` up front, on readiness events, and on a short retry loop while paused. Give up
 * only when no frame decodes within {@link REEL_PREVIEW_STALL_MS}.
 */
export function useReelPreviewPlayback({ videoRef, url, active, file }: Options) {
  // Keyed by URL so picking another file clears the previous file's issue without an effect.
  const [issueState, setIssueState] = useState<{ url: string; issue: ReelPreviewIssue } | null>(null);
  const issue = issueState && issueState.url === url ? issueState.issue : null;
  // One Sentry report per picked file (Details → Preview re-runs the effect).
  const reportedUrlRef = useRef<string | null>(null);
  // Bumped by Try Again so detection re-arms (fresh timer + listeners) for the same file.
  const [attempt, setAttempt] = useState(0);
  // Sentry context only — read at report time so a new File identity never re-runs playback.
  const describeFile = useEffectEvent(() => ({
    mime: file?.type || null,
    extension: reelVideoExtension(file?.name),
    sizeBytes: file?.size ?? null,
  }));

  // Pause only when the preview leaves (step / file change), not when Try Again re-arms —
  // that would stop the gesture-started play().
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

    let disposed = false;
    let settled = false;
    let lastPlayError: string | null = null;

    const reportFailed = (reason: string) => {
      if (disposed || settled) return;
      settled = true;
      window.clearTimeout(stallTimer);
      window.clearInterval(retryTimer);
      setIssueState({ url, issue: 'failed' });
      if (reportedUrlRef.current === url) return;
      reportedUrlRef.current = url;
      captureException(new Error('Reel preview could not decode the picked video'), {
        reason,
        readyState: video.readyState,
        networkState: video.networkState,
        mediaErrorCode: video.error?.code ?? null,
        mediaErrorMessage: video.error?.message || null,
        lastPlayError,
        attempt,
        ...describeFile(),
      });
    };

    const tryPlay = () => {
      if (disposed || !video.paused) return;
      video.play().catch((err: unknown) => {
        lastPlayError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      });
    };

    const onPlaying = () => {
      if (disposed) return;
      settled = true;
      window.clearTimeout(stallTimer);
      window.clearInterval(retryTimer);
      setIssueState((prev) => (prev && prev.url === url ? null : prev));
    };

    const onError = () => reportFailed('media_error');

    const onStall = () => {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) reportFailed('no_frame_timeout');
      // Frame exists but play hasn't started — keep retrying; muted autoplay often lands late.
    };

    const readyEvents = ['loadedmetadata', 'loadeddata', 'canplay'] as const;
    for (const name of readyEvents) video.addEventListener(name, tryPlay);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('error', onError);
    const stallTimer = window.setTimeout(onStall, REEL_PREVIEW_STALL_MS);
    const retryTimer = window.setInterval(tryPlay, REEL_PREVIEW_RETRY_MS);

    if (video.error) onError();
    else tryPlay();

    return () => {
      disposed = true;
      window.clearTimeout(stallTimer);
      window.clearInterval(retryTimer);
      for (const name of readyEvents) video.removeEventListener(name, tryPlay);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
    };
  }, [active, attempt, url, videoRef]);

  /**
   * Try Again. `play()` runs synchronously inside the tap (gesture-backed on iOS);
   * the attempt bump re-arms detection so a second stall reports again.
   */
  const retryFromTap = useCallback(() => {
    const video = videoRef.current;
    if (!video || !url) return;
    if (video.error || video.readyState === HTMLMediaElement.HAVE_NOTHING) video.load();
    video.play().catch(() => {
      /* Re-armed detection decides the state; Next still works (server re-encodes). */
    });
    setAttempt((n) => n + 1);
  }, [url, videoRef]);

  return { issue, retryFromTap };
}
