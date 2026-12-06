/**
 * Shared mid-roll suppress for HTML5 + YouTube players.
 *
 * - `mute` — live watch: silence only, stream keeps playing under the wall
 * - `pause` — VOD: mute + pause; resume only if the viewer was playing before
 *
 * Restore always mirrors the pre-break mute/paused snapshot (never force unmute/play).
 */

export type PlaybackSuppressMode = 'mute' | 'pause';

// ── HTML5 video (HLS live, upload VOD) ──────────────────────────────────────

export type HtmlVideoSuppressSnapshot = {
  muted: boolean;
  paused: boolean;
};

export function suppressHtmlVideo(video: HTMLVideoElement, mode: PlaybackSuppressMode): HtmlVideoSuppressSnapshot {
  const snapshot: HtmlVideoSuppressSnapshot = {
    muted: video.muted,
    paused: video.paused,
  };
  video.muted = true;
  if (mode === 'pause') video.pause();
  return snapshot;
}

export function restoreHtmlVideo(
  video: HTMLVideoElement,
  snapshot: HtmlVideoSuppressSnapshot,
  mode: PlaybackSuppressMode
): void {
  video.muted = snapshot.muted;
  if (mode === 'pause' && !snapshot.paused) {
    void video.play().catch(() => undefined);
  }
}

/** Apply suppress for the lifetime of a break; restores on cleanup. */
export function startHtmlVideoSuppress(
  getVideo: () => HTMLVideoElement | null,
  mode: PlaybackSuppressMode
): () => void {
  const video = getVideo();
  if (!video) return () => undefined;
  const snapshot = suppressHtmlVideo(video, mode);
  return () => {
    const current = getVideo();
    if (current) restoreHtmlVideo(current, snapshot, mode);
  };
}

// ── YouTube iframe (enablejsapi=1) ───────────────────────────────────────────

export type YoutubeEmbedCommand = 'mute' | 'unMute' | 'pauseVideo' | 'playVideo' | 'getMuted' | 'getPlayerState';

/** YT.PlayerState — paused / ended / cued count as “was paused” for restore. */
const YT_PAUSED_STATES = new Set([0, 2, 5]);

export type YoutubeSuppressSnapshot = {
  muted: boolean;
  paused: boolean;
};

type YoutubeEmbedTarget = HTMLIFrameElement | null | (() => HTMLIFrameElement | null);

function resolveYoutubeEmbed(target: YoutubeEmbedTarget): HTMLIFrameElement | null {
  return typeof target === 'function' ? target() : target;
}

/** postMessage command for a YouTube iframe with enablejsapi=1. */
export function postYoutubeCommand(iframe: HTMLIFrameElement | null, func: YoutubeEmbedCommand): void {
  iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*');
}

/** Ask the embed to start sending API events (needed before early commands stick). */
export function listenToYoutubeEmbed(iframe: HTMLIFrameElement | null): void {
  iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
}

/** Silence (and optionally pause) the embed under a mid-roll wall. */
export function suppressYoutubeEmbed(iframe: HTMLIFrameElement | null, mode: PlaybackSuppressMode = 'mute'): void {
  postYoutubeCommand(iframe, 'mute');
  if (mode === 'pause') postYoutubeCommand(iframe, 'pauseVideo');
}

/**
 * Restore after a break from the pre-suppress snapshot.
 * Does not force play/unmute — mirrors HTML5 restoreHtmlVideo.
 */
export function restoreYoutubeEmbed(
  iframe: HTMLIFrameElement | null,
  {
    mode = 'mute',
    snapshot,
  }: {
    mode?: PlaybackSuppressMode | undefined;
    snapshot: YoutubeSuppressSnapshot;
  }
): void {
  if (mode === 'pause' && !snapshot.paused) {
    postYoutubeCommand(iframe, 'playVideo');
  }
  if (!snapshot.muted) {
    postYoutubeCommand(iframe, 'unMute');
  }
}

/** Parse mute / playerState from a YouTube postMessage payload. */
export function parseYoutubePlayerInfo(data: unknown): Partial<YoutubeSuppressSnapshot> | null {
  let parsed: unknown = data;
  if (typeof data === 'string') {
    try {
      parsed = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as { event?: unknown; info?: unknown; data?: unknown };

  const info =
    record.info && typeof record.info === 'object'
      ? (record.info as Record<string, unknown>)
      : record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : null;
  if (!info) return null;

  const out: Partial<YoutubeSuppressSnapshot> = {};
  if (typeof info.muted === 'boolean') out.muted = info.muted;
  if (typeof info.playerState === 'number') out.paused = YT_PAUSED_STATES.has(info.playerState);
  return out.muted !== undefined || out.paused !== undefined ? out : null;
}

const SUPPRESS_RETRY_MS = 400;
const SNAPSHOT_WAIT_MS = 250;
const MAX_SUPPRESS_ATTEMPTS = 20;

/**
 * Capture pre-break mute/paused, then keep suppress applied until the embed acks.
 * Timer-only retries (no per-message re-suppress) to avoid ping-pong with status spam.
 */
export function startYoutubeEmbedSuppressLoop(
  target: YoutubeEmbedTarget,
  { mode = 'mute' }: { mode?: PlaybackSuppressMode | undefined } = {}
): () => void {
  /** Safe defaults: don't force unmute/play if we never learned prior state. */
  const snapshot: YoutubeSuppressSnapshot = { muted: true, paused: mode === 'pause' };
  let snapshotLocked = false;
  let suppressStarted = false;
  let acked = false;
  let attempts = 0;
  let intervalId: number | null = null;

  const iframeNow = () => resolveYoutubeEmbed(target);

  function applySuppress() {
    if (acked) return;
    attempts += 1;
    suppressYoutubeEmbed(iframeNow(), mode);
    if (attempts >= MAX_SUPPRESS_ATTEMPTS) stopRetry();
  }

  function stopRetry() {
    if (intervalId != null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function beginSuppress() {
    if (suppressStarted) return;
    suppressStarted = true;
    snapshotLocked = true;
    applySuppress();
    intervalId = window.setInterval(applySuppress, SUPPRESS_RETRY_MS);
  }

  function onMessage(event: MessageEvent) {
    const iframe = iframeNow();
    if (!iframe || event.source !== iframe.contentWindow) return;

    const info = parseYoutubePlayerInfo(event.data);
    if (!info) return;

    if (!snapshotLocked) {
      if (typeof info.muted === 'boolean') snapshot.muted = info.muted;
      if (typeof info.paused === 'boolean') snapshot.paused = info.paused;
      return;
    }

    // Once suppress is on, stop retrying when the embed reports the desired state.
    const mutedOk = info.muted === true;
    const pausedOk = mode === 'mute' || info.paused === true;
    if (mutedOk && pausedOk) {
      acked = true;
      stopRetry();
    }
  }

  window.addEventListener('message', onMessage);

  const iframe = iframeNow();
  listenToYoutubeEmbed(iframe);
  // Probe current state before we mute (infoDelivery answers when the API is ready).
  postYoutubeCommand(iframe, 'getMuted');
  postYoutubeCommand(iframe, 'getPlayerState');

  const startId = window.setTimeout(beginSuppress, SNAPSHOT_WAIT_MS);

  return () => {
    window.clearTimeout(startId);
    stopRetry();
    window.removeEventListener('message', onMessage);
    restoreYoutubeEmbed(iframeNow(), { mode, snapshot: { ...snapshot } });
  };
}
