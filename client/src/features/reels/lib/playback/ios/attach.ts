/**
 * iOS reel attach — progressive or native HLS (`video.src` + `load()`).
 * Never uses hls.js (MSE) on this platform.
 */

import { applyInlineVideoAttributes, setReelVideoMuted } from '@/features/reels/lib/inlineVideo';

import type { ReelAttachHandle, StartReelAttachOptions } from '../attachContract';
import { attachProgressiveSource } from '../progressive';
import { hardResetVideo } from '../videoReset';
import { armActiveAttachWatchdog, createMediaErrorRecovery } from '../watchdog';
import { canPlayNativeHls } from './canNative';

export function startIosReelAttach(options: StartReelAttachOptions): ReelAttachHandle {
  const { video, url, mode, role, attempt, cancelled, onReady, onError, onRetry, applyResume, bindHls } = options;

  let readyHandled = false;
  let clearWatchdog = () => {};
  let removeMedia = () => {};
  const recovery = createMediaErrorRecovery({ attempt, cancelled, onRetry, onError });

  const markReady = () => {
    if (cancelled() || readyHandled) return;
    readyHandled = true;
    clearWatchdog();
    applyResume(video);
    onReady();
    if (role !== 'active') {
      setReelVideoMuted(video, true);
      try {
        video.pause();
      } catch {
        // Ignore.
      }
    }
  };

  // Also mid-play (watchdog is first-frame only): retry with back-off before showing a failure.
  const onMediaError = () => {
    clearWatchdog();
    recovery.handle();
  };

  const armWatchdog = () =>
    armActiveAttachWatchdog({
      video,
      role,
      attempt,
      cancelled,
      isReady: () => readyHandled,
      onRetry,
      onError,
    });

  applyInlineVideoAttributes(video);
  bindHls(null);
  hardResetVideo(video);

  if (mode === 'progressive') {
    removeMedia = attachProgressiveSource(video, url, markReady, onMediaError);
    clearWatchdog = armWatchdog();
  } else if (canPlayNativeHls(video)) {
    // destroy already cleared src; load() after assign so WebKit actually starts.
    removeMedia = attachProgressiveSource(video, url, markReady, onMediaError);
    try {
      video.load();
    } catch {
      // Ignore.
    }
    clearWatchdog = armWatchdog();
  } else {
    // Rare: older WKWebView without HLS — surface fail (do not pull hls.js onto iOS).
    onError('unsupported');
  }

  return {
    dispose: () => {
      clearWatchdog();
      recovery.dispose();
      removeMedia();
      bindHls(null);
      hardResetVideo(video);
    },
    // Promotion of a not-ready / failed neighbor re-attaches as active in useReelAttach.
    onPromote: () => {},
  };
}
