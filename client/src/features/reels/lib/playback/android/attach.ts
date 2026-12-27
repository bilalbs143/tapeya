/**
 * Android reel attach — progressive or hls.js MSE.
 * Never uses native HLS (Chromium canPlayType lies and stalls forever).
 */

import { applyInlineVideoAttributes, setReelVideoMuted } from '@/features/reels/lib/inlineVideo';

import type { ReelAttachHandle, StartReelAttachOptions } from '../attachContract';
import { attachMseHls, type MseHlsHandle } from '../mse/attachHls';
import { attachProgressiveSource } from '../progressive';
import { hardResetVideo } from '../videoReset';
import { armActiveAttachWatchdog, createMediaErrorRecovery } from '../watchdog';

export function startAndroidReelAttach(options: StartReelAttachOptions): ReelAttachHandle {
  const { video, url, mode, role, attempt, cancelled, onReady, onError, onRetry, applyResume, bindHls } = options;

  let readyHandled = false;
  let clearWatchdog = () => {};
  let removeProgressive = () => {};
  let mse: MseHlsHandle | null = null;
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

  // Media error / fatal hls.js (after its own recoveries) — re-attach with back-off, then give up.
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
      downloadProgress: mse?.downloadProgress,
      onRetry,
      onError,
    });

  applyInlineVideoAttributes(video);
  bindHls(null);
  hardResetVideo(video);

  if (mode === 'progressive') {
    removeProgressive = attachProgressiveSource(video, url, markReady, onMediaError);
    clearWatchdog = armWatchdog();
  } else {
    mse = attachMseHls({
      video,
      url,
      role,
      onReady: markReady,
      onFatal: onMediaError,
      bindHls,
    });
    if (!mse) {
      onError('unsupported');
    } else if (role === 'active') {
      clearWatchdog = armWatchdog();
    }
  }

  return {
    dispose: () => {
      clearWatchdog();
      recovery.dispose();
      removeProgressive();
      mse?.destroy();
      mse = null;
      bindHls(null);
      hardResetVideo(video);
    },
    onPromote: (nextRole) => {
      mse?.promote(nextRole);
    },
  };
}
