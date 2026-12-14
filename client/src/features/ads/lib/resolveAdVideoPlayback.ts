export type AdVideoPlayback = {
  url: string;
  mode: 'hls' | 'progressive';
};

type AdVideoCreativeUrls = {
  hlsUrl?: string | null | undefined;
  videoUrl?: string | null | undefined;
};

/** Prefer HLS master; fall back to progressive original. */
export function resolveAdVideoPlayback(creative: AdVideoCreativeUrls | null | undefined): AdVideoPlayback | null {
  if (!creative) return null;
  const hls = creative.hlsUrl?.trim() || null;
  if (hls) return { url: hls, mode: 'hls' };
  const progressive = creative.videoUrl?.trim() || null;
  if (progressive) return { url: progressive, mode: 'progressive' };
  return null;
}
