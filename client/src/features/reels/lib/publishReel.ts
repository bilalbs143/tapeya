import { selectAccessToken } from '@/shared/store/authSlice';
import { store } from '@/shared/store/store';

import type { ReelUploadStatus } from '../api/reelsApi';
import type { Reel } from '../model/schemas';
import { REEL_UPLOAD_PROGRESS } from './reelUploadProgress';
import { type ReelUploadLimits, scanReelVideo } from './reelVideoFormats';
import { uploadReelPartWithProgress } from './uploadReelPart';

type MutationTrigger<Arg, Result> = {
  (arg: Arg): { unwrap: () => Promise<Result> };
};

export type PublishReelMutations = {
  createReel: MutationTrigger<{ caption?: string | undefined; client_duration_ms?: number | undefined }, Reel>;
  initMultipart: MutationTrigger<number, { upload_id: string; part_size?: number | undefined }>;
  getUploadStatus: MutationTrigger<{ id: number; uploadId: string }, ReelUploadStatus>;
  completeMultipart: MutationTrigger<
    {
      id: number;
      uploadId: string;
      totalParts: number;
      filename?: string | undefined;
      contentType?: string | undefined;
    },
    Reel
  >;
  abortMultipart: MutationTrigger<{ id: number; uploadId: string }, unknown>;
  deleteReel: MutationTrigger<number, unknown>;
};

export type PublishProgress = { stage: string; percent: number };

/** Where an interrupted upload stopped. The session keeps it so Try Again resumes instead of restarting. */
export type ReelUploadCheckpoint = {
  reelId: number | null;
  uploadId: string | null;
  partSize: number | null;
};

export function newUploadCheckpoint(): ReelUploadCheckpoint {
  return { reelId: null, uploadId: null, partSize: null };
}

/**
 * network  — connection dropped / offline (retryable)
 * server   — our API or storage failed (retryable)
 * file_read — the phone could not read the picked video (retryable, but Android often
 *   revokes the picked file for good, so picking it again is the main way out)
 * rejected — server refused the video (too big, not a video, signed out); retry will not help
 */
export type ReelUploadErrorKind = 'network' | 'server' | 'file_read' | 'rejected';

export type ReelUploadStep = 'scan' | 'create' | 'init' | 'status' | 'read' | 'part' | 'complete';

export class ReelUploadError extends Error {
  readonly kind: ReelUploadErrorKind;
  readonly step: ReelUploadStep;
  readonly partNumber: number | null;
  readonly totalParts: number | null;
  readonly httpStatus: number | string | null;
  readonly apiType: string | null;
  readonly apiMessage: string | null;

  constructor(
    kind: ReelUploadErrorKind,
    message: string,
    ctx: { step: ReelUploadStep; partNumber?: number | null; totalParts?: number | null; cause?: unknown }
  ) {
    super(message, { cause: ctx.cause });
    this.name = 'ReelUploadError';
    this.kind = kind;
    this.step = ctx.step;
    this.partNumber = ctx.partNumber ?? null;
    this.totalParts = ctx.totalParts ?? null;
    const e = ctx.cause as RtkErrorLike | null | undefined;
    this.httpStatus = e?.status ?? null;
    this.apiType = e?.data?.type ?? null;
    this.apiMessage = typeof e?.data?.message === 'string' ? e.data.message : null;
  }

  get retryable() {
    return this.kind !== 'rejected';
  }
}

type RtkErrorLike = {
  status?: number | string;
  data?: { message?: string; type?: string; errors?: Record<string, unknown> };
  error?: string;
  message?: string;
};

const DEFAULT_PART_SIZE = 5 * 1024 * 1024;
/** Parts sent together, so the line is not idle while the server answers each one. */
const PARALLEL_PARTS = 3;
const MAX_ATTEMPTS = 10;
const MAX_BACKOFF_MS = 15_000;
/** Longest we sit waiting for the network / app to come back before reporting the drop. */
const MAX_WAIT_FOR_USABLE_MS = 5 * 60_000;
/** Re-init / re-check passes (session expired, server missing parts) before giving up. */
const MAX_PASSES = 3;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function asErr(err: unknown): RtkErrorLike | null {
  return err && typeof err === 'object' ? (err as RtkErrorLike) : null;
}

function httpCode(err: unknown): number | null {
  const code = Number(asErr(err)?.status);
  return Number.isFinite(code) ? code : null;
}

function isNetworkError(err: unknown) {
  const status = asErr(err)?.status;
  return status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR';
}

export function isTransientUploadError(err: unknown): boolean {
  const e = asErr(err);
  if (!e) return false;
  if (isNetworkError(e)) return true;
  const type = e.data?.type;
  if (type === 'UPLOAD_FAILED' || type === 'SERVICE_UNAVAILABLE' || type === 'UPLOAD_IN_PROGRESS') return true;
  const code = httpCode(e);
  return code === 408 || code === 429 || code === 500 || code === 502 || code === 503 || code === 504;
}

function isSessionExpired(err: unknown) {
  return asErr(err)?.data?.type === 'UPLOAD_SESSION_EXPIRED';
}

/** init answers 422 {errors.reel} when the original is already stored — i.e. an earlier complete won. */
function isAlreadyUploaded(err: unknown) {
  const e = asErr(err);
  return httpCode(e) === 422 && !!e?.data?.errors && 'reel' in e.data.errors;
}

function isAppUsable() {
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  return online && visible;
}

/** Resolve once online and in the foreground (Android drops requests from a backgrounded WebView). */
function waitUntilUsable(maxMs: number): Promise<boolean> {
  if (isAppUsable()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const check = () => {
      if (!isAppUsable()) return;
      done(true);
    };
    const timer = setTimeout(() => done(false), maxMs);
    function done(ok: boolean) {
      clearTimeout(timer);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
      resolve(ok);
    }
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    // Cover the race where we become usable between the first check and the listeners.
    check();
  });
}

/** `onFailure` hears of every failed attempt, and may throw to stop trying. */
async function withRetry<T>(fn: () => Promise<T>, onFailure?: (err: unknown) => void): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      onFailure?.(err);
      if (attempt >= MAX_ATTEMPTS || !isTransientUploadError(err)) throw err;
      if (!(await waitUntilUsable(MAX_WAIT_FOR_USABLE_MS))) throw err;
      await sleep(Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (attempt - 1)));
    }
  }
}

/**
 * Read the part into memory before sending. Some Android galleries (content:// files) fail while
 * the WebView streams a File slice inside an XHR — the request then dies with no error we can see.
 * Reading first turns that into a clear, reportable file-read failure.
 */
async function readPart(file: File, start: number, end: number, ctx: { partNumber: number; totalParts: number }) {
  const expected = end - start;
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const buf = await file.slice(start, end).arrayBuffer();
      if (buf.byteLength === expected) return new Blob([buf], { type: 'application/octet-stream' });
      lastErr = new Error(`Short read: ${buf.byteLength} of ${expected} bytes`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < 3) await sleep(500 * attempt);
  }
  throw new ReelUploadError('file_read', 'Could not read the video file.', { step: 'read', ...ctx, cause: lastErr });
}

function classify(err: unknown): ReelUploadErrorKind {
  if (isNetworkError(err)) return 'network';
  if (isTransientUploadError(err)) return 'server';
  return 'rejected';
}

type PassOutcome = 'done' | 'renew' | 'resume';

/**
 * Create the reel (once) and upload the original in resumable 5 MB parts, a few at a time.
 *
 * Safety rules (each one maps to a production failure we saw):
 * - Never delete the reel here. Failures keep the checkpoint so Try Again resumes.
 * - A failed/lost complete is checked against the server before it counts as a failure —
 *   the first complete often succeeds while the phone loses the response.
 * - Expired upload sessions are renewed (re-init) instead of failing the whole upload.
 */
export async function publishReel(
  mutations: PublishReelMutations,
  {
    file,
    caption,
    clientDurationMs,
    limits,
    onProgress,
    checkpoint = newUploadCheckpoint(),
  }: {
    file: File;
    caption?: string | undefined;
    clientDurationMs?: number | undefined;
    limits?: ReelUploadLimits | undefined;
    onProgress?: ((p: PublishProgress) => void) | undefined;
    checkpoint?: ReelUploadCheckpoint | undefined;
  }
): Promise<number> {
  const { createReel, initMultipart, getUploadStatus, completeMultipart } = mutations;
  const cp = checkpoint;
  // Object bag so nested assignments stay visible to TypeScript control-flow analysis.
  const track = {
    step: 'scan' as ReelUploadStep,
    partNumber: null as number | null,
    totalParts: null as number | null,
  };
  let durationMs = clientDurationMs;

  const { scanEnd, prepareEnd, uploadEnd } = REEL_UPLOAD_PROGRESS;
  const uploadSpan = uploadEnd - prepareEnd;

  let lastPercent = -1;
  const report = (stage: string, percent: number) => {
    const next = Math.min(100, Math.max(0, Math.round(percent)));
    if (next === lastPercent && stage === 'uploading') return;
    lastPercent = next;
    onProgress?.({ stage, percent: next });
  };
  const reportBytes = (bytesUploaded: number) => {
    report('uploading', prepareEnd + (bytesUploaded / Math.max(file.size, 1)) * uploadSpan);
  };

  async function ensureReel(): Promise<number> {
    if (cp.reelId != null) return cp.reelId;
    track.step = 'create';
    const created = await withRetry(() =>
      createReel({
        caption: caption || undefined,
        client_duration_ms: durationMs || undefined,
      }).unwrap()
    );
    cp.reelId = created.id;
    return created.id;
  }

  async function serverStatus(reelId: number, uploadId: string) {
    return withRetry(() => getUploadStatus({ id: reelId, uploadId }).unwrap());
  }

  async function uploadPass(reelId: number): Promise<PassOutcome> {
    let received = new Set<number>();

    if (cp.uploadId) {
      track.step = 'status';
      const status = await serverStatus(reelId, cp.uploadId);
      if (status.completed) return 'done';
      if (status.sessionValid) received = new Set(status.receivedParts);
      else cp.uploadId = null;
    }

    if (!cp.uploadId) {
      track.step = 'init';
      try {
        const init = await withRetry(() => initMultipart(reelId).unwrap());
        cp.uploadId = init.upload_id;
        cp.partSize = init.part_size || DEFAULT_PART_SIZE;
      } catch (err) {
        if (isAlreadyUploaded(err)) return 'done';
        throw err;
      }
      received = new Set();
    }

    const uploadId = cp.uploadId;
    const partSize = cp.partSize || DEFAULT_PART_SIZE;
    track.totalParts = Math.max(1, Math.ceil(file.size / partSize));
    const parts = track.totalParts;
    const partBytes = (n: number) => Math.min(n * partSize, file.size) - (n - 1) * partSize;

    const missing: number[] = [];
    let bytesDone = 0;
    for (let n = 1; n <= parts; n += 1) {
      if (received.has(n)) bytesDone += partBytes(n);
      else missing.push(n);
    }
    const loadedBytes = new Map<number, number>();
    let bytesShown = 0;
    const reportLoaded = (n: number, loaded: number) => {
      loadedBytes.set(n, Math.min(loaded, partBytes(n)));
      const sent = [...loadedBytes.values()].reduce((sum, bytes) => sum + bytes, bytesDone);
      // A part that starts over must not pull the bar back.
      bytesShown = Math.max(bytesShown, sent);
      reportBytes(bytesShown);
    };
    reportBytes(bytesDone);

    let lanes = PARALLEL_PARTS;
    // The first failure ends the pass at once: the other parts are cut off, not waited for.
    const stop = new AbortController();

    const sendPart = async (n: number) => {
      const start = (n - 1) * partSize;
      const blob = await readPart(file, start, start + partBytes(n), { partNumber: n, totalParts: parts });
      await withRetry(
        () =>
          uploadReelPartWithProgress({
            reelId,
            uploadId,
            partNumber: n,
            file: blob,
            accessToken: selectAccessToken(store.getState()),
            signal: stop.signal,
            onUploadProgress: (loaded) => reportLoaded(n, loaded),
          }),
        (err) => {
          if (stop.signal.aborted) throw err;
          // Weak connection: one part at a time has the best chance to get through.
          if (isNetworkError(err)) lanes = 1;
        }
      );
      reportLoaded(n, partBytes(n));
    };

    const runLane = async (lane: number) => {
      while (!stop.signal.aborted && lane < lanes) {
        const n = missing.shift();
        if (n == null) return;
        try {
          await sendPart(n);
        } catch (err) {
          if (!stop.signal.aborted) {
            track.partNumber = n;
            stop.abort();
          }
          throw err;
        }
      }
    };
    track.step = 'part';
    try {
      await Promise.all(Array.from({ length: PARALLEL_PARTS }, (_, lane) => runLane(lane)));
    } catch (err) {
      if (isSessionExpired(err)) return 'renew';
      throw err;
    }
    track.partNumber = null;

    track.step = 'complete';
    report('finishing', uploadEnd + 2);
    try {
      await withRetry(() =>
        completeMultipart({
          id: reelId,
          uploadId,
          totalParts: parts,
          filename: file.name,
          contentType: file.type || undefined,
        }).unwrap()
      );
      return 'done';
    } catch (err) {
      // Ask the server what really happened before calling it a failure.
      if (isNetworkError(err) || isTransientUploadError(err) || httpCode(err) === 422) {
        const status = await serverStatus(reelId, uploadId);
        if (status.completed) return 'done';
        if (!status.sessionValid) return 'renew';
        if (httpCode(err) === 422 && !isSessionExpired(err) && status.receivedParts.length < parts) return 'resume';
      }
      throw err;
    }
  }

  async function runScan(): Promise<void> {
    // Resume already created the shell — skip scan so Try Again does not re-block.
    if (cp.reelId != null) return;

    track.step = 'scan';
    report('scanning', 0);
    const scan = await scanReelVideo(file, limits ?? {}, (scanPct) => {
      report('scanning', (scanPct / 100) * scanEnd);
    });
    if (!scan.ok) {
      throw new ReelUploadError('rejected', scan.error, { step: 'scan' });
    }
    if (durationMs == null && scan.durationSec != null) {
      durationMs = Math.round(scan.durationSec * 1000);
    }
    report('scanning', scanEnd);
  }

  async function run(): Promise<number> {
    await runScan();
    report('preparing', scanEnd + 2);
    const reelId = await ensureReel();
    report('preparing', prepareEnd);

    for (let pass = 1; ; pass += 1) {
      const outcome = await uploadPass(reelId);
      if (outcome === 'done') break;
      if (pass >= MAX_PASSES) {
        throw new ReelUploadError('server', 'Upload could not be finished.', {
          step: track.step,
          partNumber: track.partNumber,
          totalParts: track.totalParts,
        });
      }
      if (outcome === 'renew') cp.uploadId = null;
    }

    report('finishing', 100);
    return reelId;
  }

  const resuming = cp.reelId != null;
  try {
    try {
      return await run();
    } catch (err) {
      // Resuming a reel the server already cleaned up (left too long) — start a fresh one.
      if (resuming && httpCode(err) === 404 && track.step !== 'create') {
        Object.assign(cp, newUploadCheckpoint());
        return await run();
      }
      throw err;
    }
  } catch (err) {
    throw err instanceof ReelUploadError
      ? err
      : new ReelUploadError(classify(err), uploadErrorText(err), {
          step: track.step,
          partNumber: track.partNumber,
          totalParts: track.totalParts,
          cause: err,
        });
  }
}

/**
 * User chose Discard: drop the unfinished reel — but never one that actually finished
 * or is being finished right now. When we cannot tell (offline), leave it: the server
 * purges abandoned uploads after 24h.
 */
export async function discardUnfinishedReel(mutations: PublishReelMutations, cp: ReelUploadCheckpoint) {
  const reelId = cp.reelId;
  if (reelId == null) return;

  if (cp.uploadId) {
    try {
      const status = await mutations.getUploadStatus({ id: reelId, uploadId: cp.uploadId }).unwrap();
      if (status.completed) return;
    } catch {
      return;
    }
    try {
      await mutations.abortMultipart({ id: reelId, uploadId: cp.uploadId }).unwrap();
    } catch (err) {
      if (asErr(err)?.data?.type === 'UPLOAD_IN_PROGRESS') return;
    }
  }

  try {
    await mutations.deleteReel(reelId).unwrap();
  } catch {
    // Left for the server's stale-upload cleanup.
  }
}

function uploadErrorText(err: unknown): string {
  const e = asErr(err);
  const message = e?.data?.message || e?.error || e?.message;
  return typeof message === 'string' && message ? message : 'Could not publish reel.';
}

export function uploadErrorMessage(err: unknown): string {
  const kind = err instanceof ReelUploadError ? err.kind : classify(err);
  switch (kind) {
    case 'network':
      return 'Your connection dropped. Your progress is saved — tap Try Again when you are back online.';
    case 'server':
      return 'We could not save your reel just now. Your progress is saved — tap Try Again.';
    case 'file_read':
      return 'Your phone stopped sharing this video with the app. Pick it again from your gallery to post it.';
    default: {
      if (err instanceof ReelUploadError && err.message) return err.message;
      const apiMessage = asErr(err)?.data?.message;
      return typeof apiMessage === 'string' && apiMessage
        ? apiMessage
        : 'Could not publish this reel. Please try a different video.';
    }
  }
}
