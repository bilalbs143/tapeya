import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  isVideoFileReadable,
  scanReelVideo,
  UNREADABLE_VIDEO_MESSAGE,
  validateReelVideoForUpload,
} from './reelVideoFormats';

const probe = vi.hoisted(() => vi.fn(async (_file?: Blob): Promise<number | null> => 12));

vi.mock('./reelVideoProbe', () => ({
  probeReelVideoDuration: (file: File | Blob) => probe(file),
}));

function video(size = 128, name = 'clip.mp4', type = 'video/mp4') {
  return new File([new Uint8Array(size).fill(7)], name, { type });
}

describe('scanReelVideo', () => {
  beforeEach(() => {
    probe.mockReset();
    probe.mockResolvedValue(12);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects empty or tiny files', async () => {
    const result = await scanReelVideo(new File([new Uint8Array(8)], 'clip.mp4', { type: 'video/mp4' }));
    expect(result).toEqual({
      ok: false,
      error: 'This video looks empty or corrupted. Choose another clip.',
    });
    expect(probe).not.toHaveBeenCalled();
  });

  it('rejects disallowed formats', async () => {
    const result = await scanReelVideo(new File([new Uint8Array(128)], 'clip.avi', { type: 'video/x-msvideo' }));
    expect(result).toEqual({
      ok: false,
      error: 'Please choose a phone video (MP4, MOV, M4V, WebM, or 3GP).',
    });
  });

  it('rejects oversized files', async () => {
    const result = await scanReelVideo(video(3 * 1024 * 1024), { maxUploadMb: 1 });
    expect(result).toEqual({
      ok: false,
      error: 'Video is too large. Max size is 1 MB.',
    });
  });

  it('rejects unreadable gallery files', async () => {
    const file = video();
    vi.spyOn(file, 'slice').mockReturnValue({
      arrayBuffer: () => Promise.reject(new Error('content:// read failed')),
    } as unknown as Blob);

    const result = await scanReelVideo(file);
    expect(result).toEqual({ ok: false, error: UNREADABLE_VIDEO_MESSAGE });
  });

  it('rejects videos that are too short or too long', async () => {
    probe.mockResolvedValue(2);
    await expect(scanReelVideo(video(), { minDurationSeconds: 5 })).resolves.toEqual({
      ok: false,
      error: 'Video is too short. Minimum length is 5s.',
    });

    probe.mockResolvedValue(120);
    await expect(scanReelVideo(video(), { maxDurationSeconds: 60 })).resolves.toEqual({
      ok: false,
      error: 'Video is too long. Maximum length is 60s.',
    });
  });

  it('fails when duration limits are set but metadata cannot be read', async () => {
    probe.mockResolvedValue(null);
    await expect(scanReelVideo(video(), { maxDurationSeconds: 60 })).resolves.toEqual({
      ok: false,
      error: "Could not read this video's details. Try another export from your gallery.",
    });
  });

  it('reports scan progress and passes a valid video', async () => {
    const ticks: number[] = [];
    const result = await scanReelVideo(video(), {}, (pct) => ticks.push(pct));

    expect(result).toEqual({ ok: true, durationSec: 12 });
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.at(-1)).toBe(100);
  });

  it('validateReelVideoForUpload shares the scan core', async () => {
    await expect(validateReelVideoForUpload(video())).resolves.toEqual({ ok: true, durationSec: 12 });
  });
});

describe('isVideoFileReadable', () => {
  it('accepts a readable file and rejects one whose bytes cannot be read', async () => {
    expect(await isVideoFileReadable(video())).toBe(true);

    const broken = video();
    vi.spyOn(broken, 'slice').mockReturnValue({
      arrayBuffer: () => Promise.reject(new Error('content:// read failed')),
    } as unknown as Blob);
    expect(await isVideoFileReadable(broken)).toBe(false);
  });

  it('tries again when a good file fails its first read', async () => {
    const flaky = video();
    vi.spyOn(flaky, 'slice').mockReturnValueOnce({
      arrayBuffer: () => Promise.reject(new Error('content:// read failed')),
    } as unknown as Blob);
    expect(await isVideoFileReadable(flaky)).toBe(true);
  });
});
