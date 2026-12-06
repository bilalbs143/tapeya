/** Capture a JPEG still from a decoded `<video>`. */

const MAX_EDGE = 1080;
const JPEG_QUALITY = 0.82;

export function fitReelPosterDimensions(
  width: number,
  height: number,
  maxEdge = MAX_EDGE
): { width: number; height: number } {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(w, h);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  return {
    width: Math.max(2, Math.round((w * scale) / 2) * 2),
    height: Math.max(2, Math.round((h * scale) / 2) * 2),
  };
}

/**
 * Never rejects — tainted canvases / missing frames return `null` so create-reel
 * can continue without a poster.
 */
export function captureHtmlVideoFrameJpeg(video: HTMLVideoElement | null | undefined): Promise<Blob | null> {
  if (typeof document === 'undefined' || !video) {
    return Promise.resolve(null);
  }

  const srcW = video.videoWidth || 0;
  const srcH = video.videoHeight || 0;
  if (srcW < 1 || srcH < 1 || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return Promise.resolve(null);
  }

  try {
    const { width, height } = fitReelPosterDimensions(srcW, srcH);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    ctx.drawImage(video, 0, 0, width, height);

    return new Promise((resolve) => {
      try {
        // SecurityError on tainted canvases throws synchronously here; that must
        // not escape as a Promise rejection (outer try only covers sync setup).
        canvas.toBlob((blob) => resolve(blob && blob.size > 0 ? blob : null), 'image/jpeg', JPEG_QUALITY);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return Promise.resolve(null);
  }
}
