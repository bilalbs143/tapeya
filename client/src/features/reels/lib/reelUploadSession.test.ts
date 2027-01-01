import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PublishReelMutations } from './publishReel';
import {
  clearReelUploadSession,
  discardReelUpload,
  getReelUploadSession,
  retryReelUpload,
  startReelUpload,
  takeReelUploadDraft,
} from './reelUploadSession';

const uploadPart = vi.hoisted(() => vi.fn());
const probe = vi.hoisted(() => vi.fn(async (_file?: Blob): Promise<number | null> => 12));
const keepAwake = vi.hoisted(() => ({ acquire: vi.fn(), release: vi.fn() }));
const captureException = vi.hoisted(() => vi.fn());

vi.mock('./uploadReelPart', () => ({ uploadReelPartWithProgress: uploadPart }));
vi.mock('./reelVideoProbe', () => ({
  probeReelVideoDuration: (file: File | Blob) => probe(file),
}));
vi.mock('@/shared/native/keepAwake', () => ({
  acquireKeepAwake: keepAwake.acquire,
  releaseKeepAwake: keepAwake.release,
}));
vi.mock('@/shared/config/sentry', () => ({ captureException }));

const ok = <T>(value: T) => ({ unwrap: () => Promise.resolve(value) });
const NETWORK = { status: 'FETCH_ERROR' };

function mutations() {
  const m = {
    createReel: vi.fn(() => ok({ id: 5 })),
    initMultipart: vi.fn(() => ok({ upload_id: 'up-1', part_size: 4 })),
    getUploadStatus: vi.fn(() => ok({ sessionValid: true, completed: false, receivedParts: [1], status: 'uploading' })),
    completeMultipart: vi.fn(() => ok({ id: 5 })),
    abortMultipart: vi.fn(() => ok(null)),
    deleteReel: vi.fn(() => ok(null)),
  };
  return m as typeof m & PublishReelMutations;
}

const file = () => new File([new Uint8Array(12).fill(7)], 'clip.mp4', { type: 'video/mp4' });
const sentParts = () => uploadPart.mock.calls.map(([o]) => (o as { partNumber: number }).partNumber);

describe('reel upload session', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    uploadPart.mockReset();
    probe.mockReset();
    probe.mockResolvedValue(12);
    keepAwake.acquire.mockClear();
    keepAwake.release.mockClear();
    captureException.mockClear();
    clearReelUploadSession();
  });
  afterEach(() => {
    clearReelUploadSession();
    vi.useRealTimers();
  });

  it('fails the scan without creating a reel or reporting to Sentry', async () => {
    const m = mutations();
    const bad = new File([new Uint8Array(128)], 'clip.avi', { type: 'video/x-msvideo' });

    startReelUpload({
      file: bad,
      draft: { caption: 'Keep me', hashtags: 'cricket' },
      mutations: m,
    });
    await vi.runAllTimersAsync();

    expect(getReelUploadSession()).toMatchObject({
      status: 'error',
      retryable: false,
      needsVideoChange: true,
      reelId: null,
    });
    expect(getReelUploadSession().error).toMatch(/MP4, MOV/);
    expect(m.createReel).not.toHaveBeenCalled();
    expect(m.deleteReel).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
    expect(takeReelUploadDraft()).toEqual({ caption: 'Keep me', hashtags: 'cricket' });
  });

  it('pauses on a lasting drop, reports it, and Try Again resumes the missing part', async () => {
    const m = mutations();
    uploadPart.mockImplementation(({ partNumber }: { partNumber: number }) =>
      partNumber === 2 ? Promise.reject(NETWORK) : Promise.resolve({})
    );

    startReelUpload({ file: file(), mutations: m });
    await vi.runAllTimersAsync();

    expect(getReelUploadSession()).toMatchObject({ status: 'error', retryable: true });
    expect(m.deleteReel).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ feature: 'reel_upload', kind: 'network', step: 'part', part_number: 2, reel_id: 5 })
    );
    expect(keepAwake.acquire).toHaveBeenCalledTimes(1);
    expect(keepAwake.release).toHaveBeenCalledTimes(1);

    uploadPart.mockReset();
    uploadPart.mockResolvedValue({});
    expect(retryReelUpload()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => expect(getReelUploadSession().status).toBe('success'));

    expect(sentParts()).toEqual([2, 3]);
    expect(m.createReel).toHaveBeenCalledTimes(1);
    expect(getReelUploadSession().reelId).toBe(5);
  });

  it('asks for the video again when the phone stops sharing it, keeping the draft and Try Again', async () => {
    const m = mutations();
    // Six parts: the first three are read before the phone stops sharing the file.
    const picked = new File([new Uint8Array(24).fill(7)], 'clip.mp4', { type: 'video/mp4' });
    // Readable for the scan, revoked once the upload starts.
    uploadPart.mockImplementation(() => {
      picked.slice = () => {
        throw new DOMException('gone', 'NotReadableError');
      };
      return Promise.resolve({});
    });

    startReelUpload({ file: picked, draft: { caption: 'Keep me', hashtags: 'cricket' }, mutations: m });
    await vi.runAllTimersAsync();

    expect(getReelUploadSession()).toMatchObject({ status: 'error', retryable: true, needsVideoChange: true });
    expect(getReelUploadSession().error).toMatch(/Pick it again/);
    expect(captureException).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ kind: 'file_read', part_number: 4 })
    );
    expect(takeReelUploadDraft()).toEqual({ caption: 'Keep me', hashtags: 'cricket' });
  });

  it('Discard removes the unfinished reel and closes', async () => {
    const m = mutations();
    uploadPart.mockRejectedValue(NETWORK);

    startReelUpload({ file: file(), mutations: m });
    await vi.runAllTimersAsync();
    expect(getReelUploadSession().status).toBe('error');

    discardReelUpload();
    await vi.runAllTimersAsync();

    expect(getReelUploadSession().status).toBe('idle');
    expect(m.abortMultipart).toHaveBeenCalledWith({ id: 5, uploadId: 'up-1' });
    expect(m.deleteReel).toHaveBeenCalledWith(5);
    expect(retryReelUpload()).toBe(false);
  });
});
