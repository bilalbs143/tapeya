import { endExpiredSession } from '@/shared/api/baseApi';
import { env } from '@/shared/config/env';
import { sendForm, toFormData } from '@/shared/files';
import { store } from '@/shared/store/store';

type UploadReelPartOpts = {
  reelId: number | string;
  uploadId: string;
  partNumber: number;
  file: Blob;
  accessToken?: string | null | undefined;
  signal?: AbortSignal | undefined;
  onUploadProgress?: ((loadedBytes: number) => void) | undefined;
};

/** Sends one part of a reel. Throws what an RTK mutation's `unwrap` would, so both are retried the same way. */
export async function uploadReelPartWithProgress({
  reelId,
  uploadId,
  partNumber,
  file,
  accessToken,
  signal,
  onUploadProgress,
}: UploadReelPartOpts): Promise<void> {
  const { error } = await sendForm({
    url: `${env.VITE_API_URL}/reels/${reelId}/upload/part`,
    body: toFormData({
      upload_id: uploadId,
      part_number: partNumber,
      file: new File([file], `part-${partNumber}`, { type: file.type }),
    }),
    headers: {
      Accept: 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    signal,
    onProgress: onUploadProgress,
  });
  if (!error) return;
  if (error.status === 401) await endExpiredSession(accessToken, store);
  throw Object.assign(new Error(`Upload failed (${error.status})`), error);
}
