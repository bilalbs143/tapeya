import { type RefObject, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { captureException } from '@/shared/config/sentry';
import { isFileReadable } from '@/shared/files';

import { applyInlineVideoAttributes, setReelVideoMuted } from './inlineVideo';
import { reelVideoExtension } from './reelVideoFormats';

/** No decoded frame by this point → the phone can't play the file; show the failure panel. */
export const REEL_PREVIEW_STALL_MS = 6_000;

/**
 * `failed`: no frame could be decoded (a codec the WebView can't play). Posting still works.
 * `unreadable`: the phone no longer lets us read the file, so posting would fail too.
 */
export type ReelPreviewIssue = 'failed' | 'unreadable';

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
 * Plays the picked reel muted and looping while the Preview step is on screen, and reports
 * `issue: 'failed'` when the phone can't decode it (media error, or no frame after
 * {@link REEL_PREVIEW_STALL_MS}). Posting still works then; the server re-encodes.
 *
 * Autoplay is not forced: where the OS blocks it (iOS Low Power Mode), the WebView shows
 * its own play button and a tap starts the video.
 */
export function useReelPreviewPlayback({ videoRef, url, active, file }: Options) {
  // Remembered per URL, so picking a new file clears the failure without an extra effect.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [unreadableUrl, setUnreadableUrl] = useState<string | null>(null);
  const issue: ReelPreviewIssue | null =
    url === null || failedUrl !== url ? null : unreadableUrl === url ? 'unreadable' : 'failed';

  // Try Again bumps this to re-arm failure detection for the same file.
  const [attempt, setAttempt] = useState(0);

  // One Sentry report per failing file, even if the user goes Details → Preview again.
  const reportedUrlRef = useRef<string | null>(null);
  const reportFailure = useEffectEvent((video: HTMLVideoElement, reason: string) => {
    if (reportedUrlRef.current === url) return;
    reportedUrlRef.current = url;
    // Snapshot before the read below: the element may be reset by then.
    const context = {
      reason,
      attempt,
      readyState: video.readyState,
      networkState: video.networkState,
      mediaErrorCode: video.error?.code ?? null,
      mediaErrorMessage: video.error?.message || null,
      mime: file?.type || null,
      extension: reelVideoExtension(file?.name),
      sizeBytes: file?.size ?? null,
    };
    void (file ? isFileReadable(file) : Promise.resolve(true)).then((readable) => {
      if (!readable) setUnreadableUrl(url);
      const what = readable ? 'decode' : 'read';
      captureException(new Error(`Reel preview could not ${what} the picked video`), context);
    });
  });

  // Pause when the preview leaves. Separate from the effect below so a Try Again re-arm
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

    let decided = false;

    const fail = (reason: 'media_error' | 'no_frame_timeout') => {
      if (decided) return;
      decided = true;
      setFailedUrl(url);
      reportFailure(video, reason);
    };

    const onPlaying = () => {
      decided = true;
      setFailedUrl((prev) => (prev === url ? null : prev));
    };

    const onError = () => fail('media_error');

    const stallTimer = window.setTimeout(() => {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) fail('no_frame_timeout');
    }, REEL_PREVIEW_STALL_MS);

    video.addEventListener('playing', onPlaying);
    video.addEventListener('error', onError);

    if (video.error) onError();
    else
      video.play().catch(() => {
        /* Autoplay refused (e.g. iOS Low Power Mode): the WebView's play button takes over. */
      });

    return () => {
      window.clearTimeout(stallTimer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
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
