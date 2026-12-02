// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import {
  buildReelPrefetchQueue,
  firstM3u8Uri,
  getReelPrefetchDepth,
  isHlsPrefetchUrl,
  pickPrefetchTarget,
  prefersReducedData,
  runPrefetchPool,
  warmReelMedia,
} from './useReelPrefetch';

describe('prefersReducedData', () => {
  it('skips on save-data', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '4g' },
    });
    expect(prefersReducedData()).toBe(true);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });

  it('skips on 2g', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false, effectiveType: '2g' },
    });
    expect(prefersReducedData()).toBe(true);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });

  it('allows warm on 4g without save-data', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false, effectiveType: '4g' },
    });
    expect(prefersReducedData()).toBe(false);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });
});

describe('getReelPrefetchDepth', () => {
  it('is 0 on save-data', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '4g' },
    });
    expect(getReelPrefetchDepth()).toBe(0);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });

  it('is 4 on 3g', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false, effectiveType: '3g' },
    });
    expect(getReelPrefetchDepth()).toBe(4);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });

  it('is 6 on 4g', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false, effectiveType: '4g' },
    });
    expect(getReelPrefetchDepth()).toBe(6);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });

  it('is 2 when Network Information API is missing (iOS / Safari)', () => {
    const original = (navigator as Navigator & { connection?: unknown }).connection;
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: undefined,
    });
    expect(getReelPrefetchDepth()).toBe(2);
    Object.defineProperty(navigator, 'connection', { configurable: true, value: original });
  });
});

describe('pickPrefetchTarget', () => {
  it('prefers hls playlist when present', () => {
    expect(
      pickPrefetchTarget({
        playback: { type: 'hls', url: null, hlsUrl: 'https://cdn.test/master.m3u8' },
        posterUrl: 'https://cdn.test/b.jpg',
        videoUrl: null,
      })
    ).toBe('https://cdn.test/master.m3u8');
  });

  it('uses progressive mp4 when HLS is missing', () => {
    expect(
      pickPrefetchTarget({
        playback: { type: 'hls', url: 'https://cdn.test/a.mp4', hlsUrl: null },
        videoUrl: 'https://cdn.test/a.mp4',
        posterUrl: 'https://cdn.test/a.jpg',
      })
    ).toBe('https://cdn.test/a.mp4');
  });

  it('returns null without a media url', () => {
    expect(
      pickPrefetchTarget({
        posterUrl: 'https://cdn.test/a.jpg',
        videoUrl: null,
        playback: { type: null, url: null, hlsUrl: null },
      })
    ).toBeNull();
  });
});

describe('firstM3u8Uri', () => {
  it('resolves the first variant playlist against the master url', () => {
    const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n720/index.m3u8\n';
    expect(firstM3u8Uri(master, 'https://cdn.test/hls/master.m3u8')).toBe('https://cdn.test/hls/720/index.m3u8');
  });

  it('resolves the first segment against the variant url', () => {
    const variant = '#EXTM3U\n#EXTINF:2.0,\nseg_000.ts\n#EXTINF:2.0,\nseg_001.ts\n';
    expect(firstM3u8Uri(variant, 'https://cdn.test/hls/720/index.m3u8')).toBe('https://cdn.test/hls/720/seg_000.ts');
  });

  it('returns null for empty playlists', () => {
    expect(firstM3u8Uri('#EXTM3U\n', 'https://cdn.test/master.m3u8')).toBeNull();
  });
});

describe('warmReelMedia', () => {
  it('does not fetch HLS masters (would race hls.js and cannot warm its cache)', async () => {
    const fetchMock = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      await warmReelMedia(
        {
          playback: { type: 'hls', url: null, hlsUrl: 'https://cdn.test/hls/master.m3u8' },
          posterUrl: null,
          videoUrl: null,
        },
        new AbortController().signal
      );
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('Range-warms progressive mp4', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      text: async () => '',
    }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      await warmReelMedia(
        {
          playback: { type: 'original', url: 'https://cdn.test/clip.mp4', hlsUrl: null },
          posterUrl: null,
          videoUrl: 'https://cdn.test/clip.mp4',
        },
        new AbortController().signal
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://cdn.test/clip.mp4');
      expect((fetchMock.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({
        Range: 'bytes=0-786431',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('isHlsPrefetchUrl', () => {
  it('detects m3u8 and /hls/ paths', () => {
    expect(isHlsPrefetchUrl('https://cdn.test/master.m3u8')).toBe(true);
    expect(isHlsPrefetchUrl('https://cdn.test/hls/720/index.m3u8?x=1')).toBe(true);
    expect(isHlsPrefetchUrl('https://cdn.test/clip.mp4')).toBe(false);
  });
});

describe('runPrefetchPool', () => {
  it('runs with bounded concurrency and preserves start order priority', async () => {
    const seen: string[] = [];
    const controller = new AbortController();
    await runPrefetchPool(
      ['a', 'b', 'c'],
      async (item) => {
        seen.push(`start:${item}`);
        await Promise.resolve();
        seen.push(`end:${item}`);
      },
      2,
      controller.signal
    );
    expect(seen[0]).toBe('start:a');
    expect(seen).toContain('start:b');
    expect(seen).toContain('end:c');
    expect(seen.filter((entry) => entry.startsWith('start:'))).toEqual(['start:a', 'start:b', 'start:c']);
  });
});

describe('buildReelPrefetchQueue', () => {
  const mk = (id: number) => ({
    posterUrl: `https://cdn.test/${id}.jpg`,
    videoUrl: null as string | null,
    playback: { type: 'hls' as const, url: null, hlsUrl: `https://cdn.test/${id}.m3u8` },
  });

  it('puts the active reel first, then upcoming by offset', () => {
    const reels = [mk(0), mk(1), mk(2), mk(3)];
    expect(buildReelPrefetchQueue(reels, 0, 2).map((r) => r.playback.hlsUrl)).toEqual([
      'https://cdn.test/0.m3u8',
      'https://cdn.test/1.m3u8',
      'https://cdn.test/2.m3u8',
    ]);
  });

  it('still returns the active reel when depth is 0', () => {
    const reels = [mk(0), mk(1)];
    expect(buildReelPrefetchQueue(reels, 0, 0).map((r) => r.playback.hlsUrl)).toEqual(['https://cdn.test/0.m3u8']);
  });
});
