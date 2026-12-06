/** Shared percent bands for the reel upload progress dialog + publishReel reports. */

export const REEL_UPLOAD_PROGRESS = {
  scanEnd: 12,
  prepareEnd: 18,
  uploadEnd: 92,
} as const;

export type ReelUploadProgressStage = 'scanning' | 'preparing' | 'uploading' | 'finishing';

export function reelUploadProgressStage(stage: string, percent: number): ReelUploadProgressStage {
  if (stage === 'scanning' || stage === 'preparing' || stage === 'uploading' || stage === 'finishing') {
    return stage;
  }
  if (percent < REEL_UPLOAD_PROGRESS.scanEnd) return 'scanning';
  if (percent < REEL_UPLOAD_PROGRESS.prepareEnd) return 'preparing';
  if (percent < REEL_UPLOAD_PROGRESS.uploadEnd) return 'uploading';
  return 'finishing';
}
