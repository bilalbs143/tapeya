import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReelUploadStatus } from '../api/reelsApi';
import {
  discardUnfinishedReel,
  newUploadCheckpoint,
  publishReel,
  type PublishReelMutations,
  ReelUploadError,
  uploadErrorMessage,
} from './publishReel';
import { UNREADABLE_VIDEO_MESSAGE } from './reelVideoFormats';

const uploadPart = vi.hoisted(() => vi.fn());
const probe = vi.hoisted(() => vi.fn(async (_file?: Blob): Promise<number | null> => 12));
vi.mock('./uploadReelPart', () => ({ uploadReelPartWithProgress: uploadPart }));
vi.mock('./reelVideoProbe', () => ({
  probeReelVideoDuration: (file: File | Blob) => probe(file),
}));
vi.mock('@/shared/store/store', () => ({ store: { getState: () => ({}) } }));
vi.mock('@/shared/store/authSlice', () => ({ selectAccessToken: () => 'token' }));

const REEL_ID = 41;
const PART_SIZE = 4;

const ok = <T>(value: T) => ({ unwrap: () => Promise.resolve(value) });
const fail = (err: unknown) => ({ unwrap: () => Promise.reject(err) });

const NETWORK = { status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' };
const SESSION_EXPIRED = {
  status: 422,
  data: { type: 'UPLOAD_SESSION_EXPIRED', message: 'Upload session expired or invalid.' },
};

function status(patch: Partial<ReelUploadStatus> = {}): ReelUploadStatus {
  return { sessionValid: true, completed: false, receivedParts: [], status: 'uploading', ...patch };
}

function makeMutations(overrides: Partial<Record<keyof PublishReelMutations, ReturnType<typeof vi.fn>>> = {}) {
  let uploadSeq = 0;
  const m = {
    createReel: vi.fn(() => ok({ id: REEL_ID })),
    initMultipart: vi.fn(() => ok({ upload_id: `up-${++uploadSeq}`, part_size: PART_SIZE })),
    getUploadStatus: vi.fn(() => ok(status())),
    completeMultipart: vi.fn(() => ok({ id: REEL_ID })),
    abortMultipart: vi.fn(() => ok(null)),
    deleteReel: vi.fn(() => ok(null)),
    ...overrides,
  };
  return m as typeof m & PublishReelMutations;
}

/** 12 bytes at part size 4 → 3 parts (also clears the scan min-bytes floor). */
const video = () => new File([new Uint8Array(12).fill(7)], 'clip.mp4', { type: 'video/mp4' });

async function settle<T>(promise: Promise<T>): Promise<T> {
  const guarded = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error })
  );
  await vi.runAllTimersAsync();
  const result = await guarded;
  if ('error' in result) throw result.error;
  return result.value;
}

const sentParts = () => uploadPart.mock.calls.map(([opts]) => (opts as { partNumber: number }).partNumber);

describe('publishReel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    uploadPart.mockReset();
    uploadPart.mockResolvedValue({});
    probe.mockReset();
    probe.mockResolvedValue(12);
  });
  afterEach(() => vi.useRealTimers());

  it('scans before create and never creates when the scan fails', async () => {
    const m = makeMutations();
    const file = new File([new Uint8Array(128)], 'clip.avi', { type: 'video/x-msvideo' });
    const stages: string[] = [];

    const err = (await settle(publishReel(m, { file, onProgress: (p) => stages.push(p.stage) })).catch(
      (e: unknown) => e
    )) as ReelUploadError;

    expect(err.kind).toBe('rejected');
    expect(err.step).toBe('scan');
    expect(err.retryable).toBe(false);
    expect(uploadErrorMessage(err)).toMatch(/MP4, MOV/);
    expect(m.createReel).not.toHaveBeenCalled();
    expect(uploadPart).not.toHaveBeenCalled();
    expect(stages[0]).toBe('scanning');
  });

  it('uploads every part, completes, and never deletes', async () => {
    const m = makeMutations();
    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);

    expect(sentParts()).toEqual([1, 2, 3]);
    expect(m.completeMultipart).toHaveBeenCalledWith(expect.objectContaining({ totalParts: 3, uploadId: 'up-1' }));
    expect(m.deleteReel).not.toHaveBeenCalled();
  });

  it('sends the part bytes read into memory, not the raw file slice', async () => {
    await settle(publishReel(makeMutations(), { file: video() }));
    const sent = (uploadPart.mock.calls[0]?.[0] as { file: Blob }).file;
    expect(sent).not.toBeInstanceOf(File);
    expect(sent.size).toBe(PART_SIZE);
  });

  it('treats a lost complete response as success when the server finished', async () => {
    const m = makeMutations({
      completeMultipart: vi.fn(() => fail(NETWORK)),
      getUploadStatus: vi.fn(() => ok(status({ completed: true, sessionValid: false, status: 'processing' }))),
    });

    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);
    expect(m.deleteReel).not.toHaveBeenCalled();
  });

  it('treats a 422 on a repeated complete as success when the original is stored', async () => {
    const m = makeMutations({
      completeMultipart: vi.fn(() => fail({ status: 422, data: { type: 'VALIDATION_ERROR' } })),
      getUploadStatus: vi.fn(() => ok(status({ completed: true, sessionValid: false }))),
    });

    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);
    expect(m.deleteReel).not.toHaveBeenCalled();
  });

  it('retries a dropped part and carries on', async () => {
    uploadPart.mockRejectedValueOnce(NETWORK).mockRejectedValueOnce(NETWORK);
    await expect(settle(publishReel(makeMutations(), { file: video() }))).resolves.toBe(REEL_ID);
    expect(sentParts().sort()).toEqual([1, 1, 2, 2, 3]);
  });

  /** Each part takes a second. Returns how many were on their way at the same time, per part sent. */
  function countTogether(outcome: (partNumber: number, call: number) => unknown = () => null) {
    const together: number[] = [];
    let sending = 0;
    uploadPart.mockImplementation(async ({ partNumber }: { partNumber: number }) => {
      together.push((sending += 1));
      const error = outcome(partNumber, together.length);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      sending -= 1;
      if (error) throw error;
    });
    return together;
  }
  const longVideo = () => new File([new Uint8Array(32).fill(7)], 'clip.mp4', { type: 'video/mp4' });

  it('sends three parts at a time, each once, and completes after the last', async () => {
    const together = countTogether();
    const m = makeMutations({
      completeMultipart: vi.fn(() => {
        expect(uploadPart).toHaveBeenCalledTimes(8);
        return ok({ id: REEL_ID });
      }),
    });

    await expect(settle(publishReel(m, { file: longVideo() }))).resolves.toBe(REEL_ID);

    expect(Math.max(...together)).toBe(3);
    expect(sentParts()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('goes on with one part at a time after the connection dropped', async () => {
    const together = countTogether((_part, call) => (call === 1 ? NETWORK : null));

    await expect(settle(publishReel(makeMutations(), { file: longVideo() }))).resolves.toBe(REEL_ID);

    expect(together.slice(0, 3)).toEqual([1, 2, 3]);
    expect(together.slice(3).every((n) => n === 1)).toBe(true);
    expect(new Set(sentParts()).size).toBe(8);
  });

  it('sends no further parts once one is refused', async () => {
    countTogether((part) => (part === 2 ? { status: 413, data: { message: 'Too big' } } : null));
    const m = makeMutations();

    const err = (await settle(publishReel(m, { file: longVideo() })).catch((e: unknown) => e)) as ReelUploadError;

    expect(err).toMatchObject({ kind: 'rejected', step: 'part', partNumber: 2 });
    expect(Math.max(...sentParts())).toBeLessThanOrEqual(4);
    expect(m.completeMultipart).not.toHaveBeenCalled();
  });

  it('reports a refused part at once and cuts off the others', async () => {
    const signals: AbortSignal[] = [];
    uploadPart.mockImplementation(({ partNumber, signal }: { partNumber: number; signal: AbortSignal }) => {
      signals.push(signal);
      return partNumber === 2 ? Promise.reject({ status: 413 }) : new Promise(() => {});
    });

    await expect(settle(publishReel(makeMutations(), { file: longVideo() }))).rejects.toMatchObject({ partNumber: 2 });

    expect(signals).toHaveLength(3);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it('never moves the progress back when a part starts over', async () => {
    const percents: number[] = [];
    let calls = 0;
    uploadPart.mockImplementation(async ({ onUploadProgress }: { onUploadProgress: (n: number) => void }) => {
      onUploadProgress(1);
      onUploadProgress(4);
      if ((calls += 1) <= 2) throw NETWORK;
    });

    await settle(publishReel(makeMutations(), { file: longVideo(), onProgress: (p) => percents.push(p.percent) }));

    expect(percents).toEqual([...percents].sort((a, b) => a - b));
    expect(percents.at(-1)).toBe(100);
  });

  it('keeps the checkpoint on a lasting drop, then resumes only the missing parts', async () => {
    const m = makeMutations();
    const checkpoint = newUploadCheckpoint();
    uploadPart.mockImplementation(({ partNumber }: { partNumber: number }) =>
      partNumber === 2 ? Promise.reject(NETWORK) : Promise.resolve({})
    );

    const err = await settle(publishReel(m, { file: video(), checkpoint })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReelUploadError);
    expect((err as ReelUploadError).kind).toBe('network');
    expect((err as ReelUploadError).retryable).toBe(true);
    expect(uploadErrorMessage(err)).toMatch(/progress is saved/);
    expect(checkpoint).toEqual({ reelId: REEL_ID, uploadId: 'up-1', partSize: PART_SIZE });
    expect(m.deleteReel).not.toHaveBeenCalled();
    expect(m.abortMultipart).not.toHaveBeenCalled();

    // Try Again: server already holds part 1.
    uploadPart.mockReset();
    uploadPart.mockResolvedValue({});
    m.getUploadStatus.mockImplementation(() => ok(status({ receivedParts: [1] })));

    await expect(settle(publishReel(m, { file: video(), checkpoint }))).resolves.toBe(REEL_ID);
    expect(m.createReel).toHaveBeenCalledTimes(1);
    expect(m.initMultipart).toHaveBeenCalledTimes(1);
    expect(sentParts()).toEqual([2, 3]);
  });

  it('renews an expired upload session and re-sends every part', async () => {
    uploadPart.mockRejectedValueOnce(SESSION_EXPIRED);
    const m = makeMutations();

    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);
    expect(m.initMultipart).toHaveBeenCalledTimes(2);
    expect(sentParts()).toEqual([1, 2, 3, 1, 2, 3]);
    expect(m.completeMultipart).toHaveBeenCalledWith(expect.objectContaining({ uploadId: 'up-2' }));
  });

  it('re-inits on resume when the server session expired', async () => {
    const m = makeMutations({ getUploadStatus: vi.fn(() => ok(status({ sessionValid: false }))) });
    const checkpoint = { reelId: REEL_ID, uploadId: 'old', partSize: PART_SIZE };

    await expect(settle(publishReel(m, { file: video(), checkpoint }))).resolves.toBe(REEL_ID);
    expect(m.createReel).not.toHaveBeenCalled();
    expect(m.initMultipart).toHaveBeenCalledTimes(1);
    expect(sentParts()).toEqual([1, 2, 3]);
  });

  it('treats "original already uploaded" on init as success', async () => {
    const m = makeMutations({
      initMultipart: vi.fn(() =>
        fail({ status: 422, data: { type: 'VALIDATION_ERROR', errors: { reel: ['Original already uploaded.'] } } })
      ),
    });

    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);
    expect(uploadPart).not.toHaveBeenCalled();
  });

  it('waits out a 409 while another complete is still running', async () => {
    const m = makeMutations({
      completeMultipart: vi
        .fn()
        .mockReturnValueOnce(fail({ status: 409, data: { type: 'UPLOAD_IN_PROGRESS' } }))
        .mockReturnValue(ok({ id: REEL_ID })),
    });

    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);
    expect(m.completeMultipart).toHaveBeenCalledTimes(2);
  });

  it('re-sends parts the server is missing when complete says so', async () => {
    const m = makeMutations({
      completeMultipart: vi
        .fn()
        .mockReturnValueOnce(fail({ status: 422, data: { type: 'VALIDATION_ERROR', message: 'Missing part 3.' } }))
        .mockReturnValue(ok({ id: REEL_ID })),
      getUploadStatus: vi.fn(() => ok(status({ receivedParts: [1, 2] }))),
    });

    await expect(settle(publishReel(m, { file: video() }))).resolves.toBe(REEL_ID);
    expect(sentParts()).toEqual([1, 2, 3, 3]);
  });

  it('reports a server rejection as not retryable with the server message', async () => {
    const m = makeMutations({
      completeMultipart: vi.fn(() =>
        fail({ status: 422, data: { type: 'VALIDATION_ERROR', message: 'File does not look like a video.' } })
      ),
      getUploadStatus: vi.fn(() => ok(status({ receivedParts: [1, 2, 3] }))),
    });

    const err = (await settle(publishReel(m, { file: video() })).catch((e: unknown) => e)) as ReelUploadError;
    expect(err.kind).toBe('rejected');
    expect(err.retryable).toBe(false);
    expect(err.step).toBe('complete');
    expect(uploadErrorMessage(err)).toBe('File does not look like a video.');
  });

  it('rejects an unreadable file during scan before createReel', async () => {
    const file = video();
    vi.spyOn(file, 'slice').mockReturnValue({
      arrayBuffer: () => Promise.reject(new DOMException('NotReadableError')),
    } as unknown as Blob);

    const m = makeMutations();
    const err = (await settle(publishReel(m, { file })).catch((e: unknown) => e)) as ReelUploadError;
    expect(err.kind).toBe('rejected');
    expect(err.step).toBe('scan');
    expect(err.retryable).toBe(false);
    expect(uploadErrorMessage(err)).toBe(UNREADABLE_VIDEO_MESSAGE);
    expect(m.createReel).not.toHaveBeenCalled();
    expect(uploadPart).not.toHaveBeenCalled();
  });

  it('starts a fresh reel when resuming one the server already cleaned up', async () => {
    const m = makeMutations({
      getUploadStatus: vi.fn(() => fail({ status: 404, data: { type: 'NOT_FOUND' } })),
    });
    const checkpoint = { reelId: 7, uploadId: 'old', partSize: PART_SIZE };

    await expect(settle(publishReel(m, { file: video(), checkpoint }))).resolves.toBe(REEL_ID);
    expect(m.createReel).toHaveBeenCalledTimes(1);
    expect(checkpoint.reelId).toBe(REEL_ID);
  });
});

describe('discardUnfinishedReel', () => {
  it('never deletes a reel the server finished', async () => {
    const m = makeMutations({ getUploadStatus: vi.fn(() => ok(status({ completed: true }))) });
    await discardUnfinishedReel(m, { reelId: REEL_ID, uploadId: 'up', partSize: PART_SIZE });
    expect(m.abortMultipart).not.toHaveBeenCalled();
    expect(m.deleteReel).not.toHaveBeenCalled();
  });

  it('aborts then deletes an unfinished reel', async () => {
    const m = makeMutations();
    await discardUnfinishedReel(m, { reelId: REEL_ID, uploadId: 'up', partSize: PART_SIZE });
    expect(m.abortMultipart).toHaveBeenCalledWith({ id: REEL_ID, uploadId: 'up' });
    expect(m.deleteReel).toHaveBeenCalledWith(REEL_ID);
  });

  it('leaves the reel alone while a complete is still running', async () => {
    const m = makeMutations({
      abortMultipart: vi.fn(() => fail({ status: 409, data: { type: 'UPLOAD_IN_PROGRESS' } })),
    });
    await discardUnfinishedReel(m, { reelId: REEL_ID, uploadId: 'up', partSize: PART_SIZE });
    expect(m.deleteReel).not.toHaveBeenCalled();
  });

  it('leaves the reel for server cleanup when it cannot check (offline)', async () => {
    const m = makeMutations({ getUploadStatus: vi.fn(() => fail(NETWORK)) });
    await discardUnfinishedReel(m, { reelId: REEL_ID, uploadId: 'up', partSize: PART_SIZE });
    expect(m.deleteReel).not.toHaveBeenCalled();
  });
});
