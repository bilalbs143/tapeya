import {
  ATTACH_IDLE_TIMEOUT_MS,
  ATTACH_MAX_ATTEMPT_MS,
  MAX_ATTACH_RETRIES,
  type ReelFailReason,
  RETRY_BACKOFF_MS,
} from './attachContract';
import type { ReelAttachRole } from './types';

const TICK_MS = 500;
// Not `suspend`: on iOS that is the HAVE_METADATA + NETWORK_IDLE stall, not progress.
const PROGRESS_EVENTS = ['progress', 'loadedmetadata', 'durationchange', 'canplay'] as const;

type ArmWatchdogOptions = {
  video: HTMLVideoElement;
  role: ReelAttachRole;
  attempt: () => number;
  cancelled: () => boolean;
  isReady: () => boolean;
  /**
   * hls.js only: changes whenever the network load moves. Segments arrive over XHR, so the
   * `<video>` shows nothing until a whole one is appended.
   */
  downloadProgress?: (() => string) | undefined;
  onRetry: () => void;
  onError: (reason: ReelFailReason) => void;
};

function bufferedEnd(video: HTMLVideoElement): number {
  try {
    const { buffered } = video;
    return buffered.length > 0 ? buffered.end(buffered.length - 1) : 0;
  } catch {
    return 0;
  }
}

/**
 * Active-only, progress-aware attach watchdog.
 *
 * An attempt only times out after {@link ATTACH_IDLE_TIMEOUT_MS} with no progress (no media
 * progress events, no readyState / buffered growth, no hls.js bytes) or after
 * {@link ATTACH_MAX_ATTEMPT_MS} since the last hls.js bytes (or the start).
 * A slow-but-downloading first segment is never torn down — re-attaching throws its bytes away.
 * Counts ticks (not wall clock) so it stays deterministic under fake timers.
 */
export function armActiveAttachWatchdog(options: ArmWatchdogOptions): () => void {
  const { video, role, attempt, cancelled, isReady, downloadProgress, onRetry, onError } = options;
  if (role !== 'active') return () => {};

  const idleTicks = Math.ceil(ATTACH_IDLE_TIMEOUT_MS / TICK_MS);
  const maxTicks = Math.ceil(ATTACH_MAX_ATTEMPT_MS / TICK_MS);
  let ticks = 0;
  let ticksSinceProgress = 0;
  let lastDownload = downloadProgress?.();
  let lastSnapshot = `${video.readyState}:${bufferedEnd(video)}`;

  const markProgress = () => {
    ticksSinceProgress = 0;
  };
  for (const name of PROGRESS_EVENTS) video.addEventListener(name, markProgress);

  const stop = () => {
    window.clearInterval(timer);
    for (const name of PROGRESS_EVENTS) video.removeEventListener(name, markProgress);
  };

  const timer = window.setInterval(() => {
    if (cancelled() || isReady()) {
      stop();
      return;
    }
    const download = downloadProgress?.();
    if (download !== lastDownload) {
      lastDownload = download;
      ticks = 0;
      ticksSinceProgress = 0;
      return;
    }
    ticks += 1;
    const snapshot = `${video.readyState}:${bufferedEnd(video)}`;
    if (snapshot !== lastSnapshot) {
      lastSnapshot = snapshot;
      ticksSinceProgress = 0;
    } else {
      ticksSinceProgress += 1;
    }
    if (ticksSinceProgress < idleTicks && ticks < maxTicks) return;

    stop();
    if (attempt() >= MAX_ATTACH_RETRIES) onError('watchdog');
    else onRetry();
  }, TICK_MS);

  return stop;
}

type MediaErrorRecoveryOptions = {
  attempt: () => number;
  cancelled: () => boolean;
  onRetry: () => void;
  onError: (reason: ReelFailReason) => void;
};

/**
 * Media `error` / fatal hls.js → back off and re-attach while the retry budget lasts, then fail.
 * Transient network blips (Wi‑Fi↔cellular, one bad segment, CDN 5xx) must not be terminal.
 */
export function createMediaErrorRecovery(options: MediaErrorRecoveryOptions): {
  handle: () => void;
  dispose: () => void;
} {
  const { attempt, cancelled, onRetry, onError } = options;
  let timer = 0;
  let handled = false;

  return {
    handle: () => {
      if (cancelled() || handled) return;
      handled = true;
      const used = attempt();
      if (used >= MAX_ATTACH_RETRIES) {
        onError('media_error');
        return;
      }
      timer = window.setTimeout(
        () => {
          if (!cancelled()) onRetry();
        },
        RETRY_BACKOFF_MS * (used + 1)
      );
    },
    dispose: () => window.clearTimeout(timer),
  };
}
