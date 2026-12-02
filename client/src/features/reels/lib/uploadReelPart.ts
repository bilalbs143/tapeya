import { env } from '@/shared/config/env';

type UploadReelPartOpts = {
  reelId: number | string;
  uploadId: string;
  partNumber: number;
  file: Blob;
  accessToken?: string | null | undefined;
  onUploadProgress?: ((loadedBytes: number) => void) | null | undefined;
  /** Give up when no bytes move for this long (slow-but-moving uploads are never cut off). */
  stallTimeoutMs?: number | undefined;
};

type UploadError = Error & { status?: number | string; data?: unknown };

export const PART_STALL_TIMEOUT_MS = 60_000;
const STALL_CHECK_MS = 5_000;

/** Multipart part upload via XHR (fetch has no upload progress). */
export function uploadReelPartWithProgress({
  reelId,
  uploadId,
  partNumber,
  file,
  accessToken = null,
  onUploadProgress = null,
  stallTimeoutMs = PART_STALL_TIMEOUT_MS,
}: UploadReelPartOpts): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const body = new FormData();
    body.append('upload_id', uploadId);
    body.append('part_number', String(partNumber));
    body.append('file', file, `part-${partNumber}`);

    let lastActivity = Date.now();
    let settled = false;
    const stallTimer = setInterval(() => {
      if (Date.now() - lastActivity < stallTimeoutMs) return;
      // Settle first: abort() fires onabort synchronously.
      fail('TIMEOUT_ERROR', 'Upload stalled');
      xhr.abort();
    }, STALL_CHECK_MS);

    function settle() {
      if (settled) return false;
      settled = true;
      clearInterval(stallTimer);
      return true;
    }

    function fail(status: string, message: string) {
      if (!settle()) return;
      const err = new Error(message) as UploadError;
      err.status = status;
      reject(err);
    }

    xhr.upload.onprogress = (event) => {
      lastActivity = Date.now();
      if (!onUploadProgress) return;
      const loaded = event.lengthComputable ? event.loaded : Math.min(event.loaded || 0, file.size);
      onUploadProgress(loaded);
    };
    // Body fully sent — the server reply is what we wait for now.
    xhr.upload.onload = () => {
      lastActivity = Date.now();
    };

    xhr.onload = () => {
      if (!settle()) return;
      let payload: { message?: string; data?: unknown } | null = null;
      try {
        payload = xhr.responseText ? (JSON.parse(xhr.responseText) as { message?: string; data?: unknown }) : null;
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload?.data ?? payload ?? {});
        return;
      }
      const err = new Error(payload?.message || `Upload failed (${xhr.status})`) as UploadError;
      // status 0 with onload is a dropped connection on some WebViews.
      err.status = xhr.status === 0 ? 'FETCH_ERROR' : xhr.status;
      err.data = payload;
      reject(err);
    };
    xhr.onerror = () => fail('FETCH_ERROR', 'Network error');
    // Stall watchdog above replaces xhr.timeout — a slow-but-moving upload must not be cut off.
    xhr.onabort = () => fail('FETCH_ERROR', 'Upload aborted');

    xhr.open('POST', `${env.VITE_API_URL}/reels/${reelId}/upload/part`);
    xhr.setRequestHeader('Accept', 'application/json');
    if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.send(body);
  });
}
