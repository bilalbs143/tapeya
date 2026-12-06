/** Browser metadata probe for reel duration (isolated for tests). */

/** Some Android content:// / HEVC WebViews never fire loadedmetadata or error. */
export const REEL_DURATION_PROBE_TIMEOUT_MS = 8_000;

/**
 * Resolve duration in seconds, or `null` when metadata cannot be read / times out.
 * Never rejects — callers decide whether missing duration is fatal.
 */
export function probeReelVideoDuration(file: File | Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    let settled = false;

    const release = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };

    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      release();
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), REEL_DURATION_PROBE_TIMEOUT_MS);

    video.onloadedmetadata = () => {
      const { duration } = video;
      finish(Number.isFinite(duration) ? duration : null);
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}
