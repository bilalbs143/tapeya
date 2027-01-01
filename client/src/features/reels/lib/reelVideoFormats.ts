/** Reel upload — allowed extensions/MIME, client validation, and pre-upload scan. */

import { captureException } from '@/shared/config/sentry';

import { probeReelVideoDuration } from './reelVideoProbe';

export { probeReelVideoDuration } from './reelVideoProbe';

export const REEL_VIDEO_EXTENSIONS = Object.freeze(['mp4', 'mov', 'm4v', 'webm', '3gp', '3gpp'] as const);

export const REEL_VIDEO_MIMES = Object.freeze([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
  'video/3gpp',
  'video/3gpp2',
  'video/hevc',
  'video/h265',
] as const);

/** Value for `<input type="file" accept="…">` — prefers gallery/camera on phones. */
export const REEL_VIDEO_ACCEPT = [
  'video/*',
  '.mp4',
  '.mov',
  '.m4v',
  '.webm',
  '.3gp',
  '.3gpp',
  ...REEL_VIDEO_MIMES,
].join(',');

/** Matches server `PostVideoFormats::assertLooksLikeVideo` floor. */
const MIN_VIDEO_BYTES = 12;

const SCAN_STEPS = 6;

const PROBE_BYTES = 64 * 1024;
const READ_ATTEMPTS = 3;
const READ_RETRY_MS = 300;

export const UNREADABLE_VIDEO_MESSAGE =
  'We could not read this video from your phone. Pick it again, or save it to your gallery first.';

const UNREADABLE_METADATA_MESSAGE = "Could not read this video's details. Try another export from your gallery.";

export function reelVideoExtension(filename: string | null | undefined): string {
  if (!filename || typeof filename !== 'string') return '';
  const match = /\.([a-z0-9]+)$/i.exec(filename.trim());
  return match?.[1]?.toLowerCase() ?? '';
}

export function isAllowedReelVideoFile(file: File | (Blob & { name?: string; type?: string }) | null): boolean {
  if (!file) return false;

  const mime = String(file.type || '')
    .toLowerCase()
    .trim();
  const ext = reelVideoExtension('name' in file ? file.name : undefined);

  if ((REEL_VIDEO_MIMES as readonly string[]).includes(mime)) return true;
  if (mime.startsWith('video/') && (REEL_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return true;
  if ((!mime || mime === 'application/octet-stream') && (REEL_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) {
    return true;
  }
  if (mime.startsWith('video/') && !ext) return true;
  return false;
}

export function formatReelMaxUploadLabel(maxUploadMb: number): string | null {
  const mb = Number(maxUploadMb);
  if (!Number.isFinite(mb) || mb <= 0) return null;
  return mb % 1 === 0 ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}

/**
 * Cheap check that the picked video can actually be read (start and end). Catches gallery
 * files the phone cannot hand over before the user writes a caption and starts uploading.
 * Tries again first: right after a pick, Android sometimes fails a read of a good file.
 */
export async function isVideoFileReadable(file: Blob): Promise<boolean> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // slice().arrayBuffer() throws on unreadable gallery URIs; a short buffer is not expected.
      await file.slice(0, Math.min(PROBE_BYTES, file.size)).arrayBuffer();
      const tailStart = Math.max(0, file.size - PROBE_BYTES);
      await file.slice(tailStart, file.size).arrayBuffer();
      return true;
    } catch (err) {
      if (attempt === READ_ATTEMPTS) {
        captureException(err, { feature: 'reel_video_read' });
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, READ_RETRY_MS * attempt));
    }
  }
}

export type ReelUploadLimits = {
  maxUploadMb?: number | undefined;
  maxDurationSeconds?: number | undefined;
  minDurationSeconds?: number | undefined;
};

export type ReelValidateOk = { ok: true; durationSec: number | null };
export type ReelValidateFail = { ok: false; error: string };
export type ReelValidateResult = ReelValidateOk | ReelValidateFail;

/**
 * Fast client scan of checks that commonly fail upload. Reports 0–100 within the scan
 * phase so the progress dialog can show a Scanning stage before createReel.
 */
export async function scanReelVideo(
  file: File,
  limits: ReelUploadLimits = {},
  onProgress?: ((percent: number) => void) | undefined
): Promise<ReelValidateResult> {
  let completed = 0;
  const tick = () => {
    completed += 1;
    onProgress?.(Math.min(100, Math.round((completed / SCAN_STEPS) * 100)));
  };

  if (!file || file.size < MIN_VIDEO_BYTES) {
    return { ok: false, error: 'This video looks empty or corrupted. Choose another clip.' };
  }
  tick();

  if (!isAllowedReelVideoFile(file)) {
    return {
      ok: false,
      error: 'Please choose a phone video (MP4, MOV, M4V, WebM, or 3GP).',
    };
  }
  tick();

  const maxUploadMb = Number(limits.maxUploadMb) || 0;
  if (maxUploadMb > 0 && file.size > maxUploadMb * 1024 * 1024) {
    const label = formatReelMaxUploadLabel(maxUploadMb);
    return {
      ok: false,
      error: label ? `Video is too large. Max size is ${label}.` : 'Video is too large.',
    };
  }
  tick();

  if (!(await isVideoFileReadable(file))) {
    return { ok: false, error: UNREADABLE_VIDEO_MESSAGE };
  }
  tick();

  const maxDurationSeconds = Number(limits.maxDurationSeconds) || 0;
  const minDurationSeconds = Number(limits.minDurationSeconds) || 0;
  const needsDuration = maxDurationSeconds > 0 || minDurationSeconds > 0;
  const durationSec = await probeReelVideoDuration(file);
  tick();

  if (needsDuration && durationSec == null) {
    return { ok: false, error: UNREADABLE_METADATA_MESSAGE };
  }

  if (durationSec != null) {
    if (minDurationSeconds > 0 && durationSec < minDurationSeconds) {
      return {
        ok: false,
        error: `Video is too short. Minimum length is ${minDurationSeconds}s.`,
      };
    }
    if (maxDurationSeconds > 0 && durationSec > maxDurationSeconds + 0.5) {
      return {
        ok: false,
        error: `Video is too long. Maximum length is ${maxDurationSeconds}s.`,
      };
    }
  }
  tick();

  return { ok: true, durationSec };
}

/** Quiet pick-time gate — same checks as publish scan, without progress UI. */
export async function validateReelVideoForUpload(
  file: File,
  limits: ReelUploadLimits = {}
): Promise<ReelValidateResult> {
  return scanReelVideo(file, limits);
}
