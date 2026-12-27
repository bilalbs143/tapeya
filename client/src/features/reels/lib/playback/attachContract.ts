import type Hls from 'hls.js';

import type { ReelAttachRole, ReelPlaybackMode } from './types';

/** Active attach gives up an attempt after this long with no load progress (bytes / readyState). */
export const ATTACH_IDLE_TIMEOUT_MS = 8000;
/** Cap per attempt, restarted by hls.js bytes (media events fire but no frame ever decodes). */
export const ATTACH_MAX_ATTEMPT_MS = 12000;
/** Re-attach attempts (watchdog or media error) before the UI shows "Couldn't play". */
export const MAX_ATTACH_RETRIES = 2;
/** Back-off before re-attaching after a media error: `RETRY_BACKOFF_MS * (attempt + 1)`. */
export const RETRY_BACKOFF_MS = 600;

/** Why an attach gave up for good — reported to Sentry. */
export type ReelFailReason = 'watchdog' | 'media_error' | 'unsupported';

export type StartReelAttachOptions = {
  video: HTMLVideoElement;
  url: string;
  mode: ReelPlaybackMode;
  role: ReelAttachRole;
  /**
   * Live re-attach count for this source (0 = first). Read at decision time, not captured:
   * it resets on first frame so a later mid-play blip still gets the full retry budget.
   */
  attempt: () => number;
  cancelled: () => boolean;
  onReady: () => void;
  onError: (reason: ReelFailReason) => void;
  onRetry: () => void;
  applyResume: (video: HTMLVideoElement) => void;
  bindHls: (hls: Hls | null) => void;
};

export type ReelAttachHandle = {
  dispose: () => void;
  /** Role flipped next→active while this attach is live (only called once the attach is ready). */
  onPromote: (role: ReelAttachRole) => void;
};
