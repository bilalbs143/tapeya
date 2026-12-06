import { useSyncExternalStore } from 'react';

import { baseApi } from '@/shared/api/baseApi';
import { captureException } from '@/shared/config/sentry';
import { acquireKeepAwake, releaseKeepAwake } from '@/shared/native/keepAwake';
import { store } from '@/shared/store/store';

import {
  discardUnfinishedReel,
  newUploadCheckpoint,
  publishReel,
  type PublishReelMutations,
  type ReelUploadCheckpoint,
  ReelUploadError,
  uploadErrorMessage,
} from './publishReel';
import type { ReelUploadLimits } from './reelVideoFormats';

export type ReelUploadStatus = 'idle' | 'uploading' | 'success' | 'error';

export type ReelUploadSession = {
  status: ReelUploadStatus;
  percent: number;
  stage: string;
  posterUrl: string | null;
  error: string | null;
  /** Error state only: Try Again can resume from where the upload stopped. */
  retryable: boolean;
  /** Error state only: scan refused the file — Change Video is the right CTA. */
  needsVideoChange: boolean;
  reelId: number | null;
};

export type ReelUploadDraft = {
  caption: string;
  hashtags: string;
};

const IDLE: ReelUploadSession = {
  status: 'idle',
  percent: 0,
  stage: 'scanning',
  posterUrl: null,
  error: null,
  retryable: false,
  needsVideoChange: false,
  reelId: null,
};

type ActiveUpload = {
  file: File;
  caption: string | undefined;
  draft: ReelUploadDraft | undefined;
  clientDurationMs: number | undefined;
  limits: ReelUploadLimits | undefined;
  mutations: PublishReelMutations;
  checkpoint: ReelUploadCheckpoint;
  attempt: number;
};

let session: ReelUploadSession = { ...IDLE };
const listeners = new Set<() => void>();
let clearTimer: ReturnType<typeof setTimeout> | null = null;
let beforeUnloadAttached = false;
let ownedPosterUrl: string | null = null;
let uploadGeneration = 0;
/** Kept after a failure so Try Again resumes with the same file and checkpoint. */
let active: ActiveUpload | null = null;

export const REEL_UPLOAD_SUCCESS_CLEAR_MS = 2200;

function emit() {
  listeners.forEach((listener) => listener());
}

function setSession(patch: Partial<ReelUploadSession>) {
  session = { ...session, ...patch };
  emit();
}

function attachBeforeUnload() {
  if (beforeUnloadAttached || typeof window === 'undefined') return;
  beforeUnloadAttached = true;
  window.addEventListener('beforeunload', onBeforeUnload);
}

function detachBeforeUnload() {
  if (!beforeUnloadAttached || typeof window === 'undefined') return;
  beforeUnloadAttached = false;
  window.removeEventListener('beforeunload', onBeforeUnload);
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (session.status !== 'uploading') return;
  event.preventDefault();
  event.returnValue = '';
}

function revokeOwnedPoster() {
  if (ownedPosterUrl) {
    URL.revokeObjectURL(ownedPosterUrl);
    ownedPosterUrl = null;
  }
}

function cancelClearTimer() {
  if (!clearTimer) return;
  clearTimeout(clearTimer);
  clearTimer = null;
}

export function clearReelUploadSession() {
  cancelClearTimer();
  uploadGeneration += 1;
  active = null;
  detachBeforeUnload();
  revokeOwnedPoster();
  session = { ...IDLE };
  emit();
}

export function getReelUploadSession() {
  return session;
}

export function subscribeReelUploadSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReelUploadSession() {
  return useSyncExternalStore(subscribeReelUploadSession, getReelUploadSession, () => IDLE);
}

function isCurrentGeneration(generation: number) {
  return generation === uploadGeneration;
}

/** Sentry: upload failures were invisible before. No caption / filename (user content). */
function reportUploadFailure(err: unknown, upload: ActiveUpload) {
  const e = err instanceof ReelUploadError ? err : null;
  captureException(err, {
    feature: 'reel_upload',
    kind: e?.kind ?? 'unknown',
    step: e?.step ?? null,
    part_number: e?.partNumber ?? null,
    total_parts: e?.totalParts ?? null,
    http_status: e?.httpStatus ?? null,
    api_type: e?.apiType ?? null,
    reel_id: upload.checkpoint.reelId,
    resumed_attempt: upload.attempt,
    file_size_mb: Math.round((upload.file.size / (1024 * 1024)) * 10) / 10,
    file_type: upload.file.type || null,
    online: typeof navigator === 'undefined' ? null : navigator.onLine,
    visibility: typeof document === 'undefined' ? null : document.visibilityState,
  });
}

function run(upload: ActiveUpload) {
  cancelClearTimer();
  uploadGeneration += 1;
  const generation = uploadGeneration;

  setSession({
    status: 'uploading',
    percent: 0,
    stage: 'scanning',
    posterUrl: ownedPosterUrl,
    error: null,
    retryable: false,
    needsVideoChange: false,
    reelId: null,
  });
  attachBeforeUnload();
  // Screen lock backgrounds the app and kills the upload on Android — hold the screen on.
  void acquireKeepAwake();

  void (async () => {
    try {
      const reelId = await publishReel(upload.mutations, {
        file: upload.file,
        caption: upload.caption,
        clientDurationMs: upload.clientDurationMs,
        limits: upload.limits,
        checkpoint: upload.checkpoint,
        onProgress: ({ stage, percent }) => {
          if (!isCurrentGeneration(generation) || session.status !== 'uploading') return;
          setSession({
            stage: typeof stage === 'string' ? stage : session.stage,
            percent: Number.isFinite(percent) ? percent : session.percent,
          });
        },
      });

      if (!isCurrentGeneration(generation)) return;
      active = null;

      // Keep poster for the success dialog; don't revoke until clear.
      ownedPosterUrl = null;

      try {
        store.dispatch(
          baseApi.util.invalidateTags([
            { type: 'Reel', id: 'LIST-mine' },
            { type: 'Reel', id: 'LIST-explore' },
            { type: 'Reel', id: reelId },
          ])
        );
      } catch {
        // ignore
      }

      setSession({ status: 'success', percent: 100, stage: 'finishing', error: null, reelId });
      detachBeforeUnload();

      clearTimer = setTimeout(() => {
        clearTimer = null;
        if (!isCurrentGeneration(generation)) return;
        clearReelUploadSession();
      }, REEL_UPLOAD_SUCCESS_CLEAR_MS);
    } catch (err) {
      if (!isCurrentGeneration(generation)) return;
      // Scan/format refusals are expected UX — don't flood Sentry.
      const isScanReject = err instanceof ReelUploadError && err.kind === 'rejected' && err.step === 'scan';
      if (!isScanReject) reportUploadFailure(err, upload);
      const retryable = !(err instanceof ReelUploadError) || err.retryable;
      if (!retryable) {
        // Nothing to resume; drop any unfinished reel shell if one was created.
        void discardUnfinishedReel(upload.mutations, upload.checkpoint);
        // Keep `active` when the user may Change Video — draft lives there until dismiss.
        if (!isScanReject) active = null;
      }
      setSession({
        status: 'error',
        error: uploadErrorMessage(err),
        retryable,
        needsVideoChange: isScanReject,
      });
      detachBeforeUnload();
    } finally {
      void releaseKeepAwake();
    }
  })();
}

export function startReelUpload(opts: {
  file: File;
  caption?: string | undefined;
  /** Form fields to restore if the scan rejects and the user taps Change Video. */
  draft?: ReelUploadDraft | undefined;
  clientDurationMs?: number | undefined;
  limits?: ReelUploadLimits | undefined;
  posterUrl?: string | null | undefined;
  mutations: PublishReelMutations;
}): boolean {
  if (session.status === 'uploading') return false;

  const { file, caption, draft, clientDurationMs, limits, posterUrl, mutations } = opts;
  if (!file || !mutations?.createReel) return false;

  // A failed upload still on screen is replaced by this one: clean it up first.
  if (active) void discardUnfinishedReel(active.mutations, active.checkpoint);

  revokeOwnedPoster();
  ownedPosterUrl = posterUrl || null;
  active = {
    file,
    caption,
    draft,
    clientDurationMs,
    limits,
    mutations,
    checkpoint: newUploadCheckpoint(),
    attempt: 0,
  };
  run(active);
  return true;
}

/** Pull the create-form draft before clearing a scan-reject session (Change Video). */
export function takeReelUploadDraft(): ReelUploadDraft | null {
  const draft = active?.draft ?? null;
  return draft ? { caption: draft.caption, hashtags: draft.hashtags } : null;
}

/** Try Again: resume the failed upload (same reel, only missing parts). */
export function retryReelUpload(): boolean {
  if (session.status !== 'error' || !active) return false;
  active.attempt += 1;
  run(active);
  return true;
}

/** Discard: remove the unfinished reel (never a finished one) and close the dialog. */
export function discardReelUpload() {
  const upload = active;
  clearReelUploadSession();
  if (upload) void discardUnfinishedReel(upload.mutations, upload.checkpoint);
}
