// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReelAttachHandle, StartReelAttachOptions } from './attachContract';

const captureException = vi.hoisted(() => vi.fn());
const starts = vi.hoisted(() => [] as StartReelAttachOptions[]);
const promotes = vi.hoisted(() => [] as string[]);

vi.mock('@/shared/config/sentry', () => ({ captureException }));
vi.mock('./platform', () => ({ getReelPlaybackPlatform: () => 'web' }));
vi.mock('./web/attach', () => ({
  startWebReelAttach: (opts: StartReelAttachOptions): ReelAttachHandle => {
    starts.push(opts);
    return { dispose: () => {}, onPromote: (role) => promotes.push(role) };
  },
}));

import { getActiveReelAttachBusy, resetReelAttachPriorityForTests, scheduleNeighborReelAttach } from './networkLock';
import { useReelAttach } from './useReelAttach';

const video = document.createElement('video');
let currentTime = 0;
Object.defineProperty(video, 'currentTime', {
  configurable: true,
  get: () => currentTime,
  set: (t: number) => {
    currentTime = t;
  },
});
video.load = vi.fn();
video.pause = vi.fn();
const videoRef = { current: video };
const playback = { type: 'hls', url: 'https://cdn.test/a/master.m3u8', hlsUrl: 'https://cdn.test/a/master.m3u8' };

function render(role: 'active' | 'next' = 'active') {
  return renderHook(({ r }: { r: 'active' | 'next' }) => useReelAttach(videoRef, playback, { role: r }), {
    initialProps: { r: role },
  });
}

/** rAF → setTimeout(0) under fake timers; flush attach scheduling + microtasks. */
async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
}

function last(): StartReelAttachOptions {
  const opts = starts.at(-1);
  if (!opts) throw new Error('no attach started');
  return opts;
}

describe('useReelAttach', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    starts.length = 0;
    promotes.length = 0;
    currentTime = 0;
    captureException.mockClear();
    resetReelAttachPriorityForTests();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('counts watchdog/error retries per source and resets the budget on manual Retry', async () => {
    const { result } = render();
    await flush();
    expect(last().attempt()).toBe(0);

    act(() => last().onRetry());
    await flush();
    expect(last().attempt()).toBe(1);

    act(() => last().onError('watchdog'));
    expect(result.current.failed).toBe(true);

    act(() => result.current.retry());
    await flush();
    expect(result.current.failed).toBe(false);
    expect(last().attempt()).toBe(0);
  });

  it('keeps the active network hold across a retry so the queued neighbor does not start', async () => {
    render();
    await flush();
    expect(getActiveReelAttachBusy()).toBe(true);

    const neighbor = vi.fn();
    scheduleNeighborReelAttach(neighbor);
    await flush();
    expect(neighbor).not.toHaveBeenCalled();

    act(() => last().onRetry());
    await flush();
    expect(neighbor).not.toHaveBeenCalled();
    expect(getActiveReelAttachBusy()).toBe(true);

    act(() => last().onReady());
    await flush();
    expect(neighbor).toHaveBeenCalledTimes(1);
  });

  it('re-attaches a neighbor that failed in the background when it is promoted', async () => {
    const { result, rerender } = render('next');
    await flush();
    expect(last().role).toBe('next');
    act(() => last().onError('media_error'));
    expect(result.current.failed).toBe(true);

    rerender({ r: 'active' });
    await flush();
    expect(result.current.failed).toBe(false);
    expect(last().role).toBe('active');
    expect(last().attempt()).toBe(0);
    expect(getActiveReelAttachBusy()).toBe(true);
  });

  it('re-attaches a neighbor that is still loading when promoted (so a watchdog is armed)', async () => {
    const { rerender } = render('next');
    await flush();
    const count = starts.length;
    rerender({ r: 'active' });
    await flush();
    expect(starts.length).toBe(count + 1);
    expect(last().role).toBe('active');
    expect(promotes).toEqual([]);
  });

  it('promotes a ready neighbor in place instead of re-attaching', async () => {
    const { rerender } = render('next');
    await flush();
    act(() => last().onReady());
    const count = starts.length;
    rerender({ r: 'active' });
    await flush();
    expect(starts.length).toBe(count);
    expect(promotes).toEqual(['active']);
  });

  it('does not call onPromote when an attach that started active becomes ready', async () => {
    render('active');
    await flush();
    act(() => last().onReady());
    await flush();
    expect(promotes).toEqual([]);
  });

  it('refills the retry budget on first frame of a normal start', async () => {
    render();
    await flush();
    act(() => last().onRetry());
    await flush();
    act(() => last().onRetry());
    await flush();
    expect(last().attempt()).toBe(2);
    act(() => last().onReady());
    expect(last().attempt()).toBe(0);
  });

  it('after a mid-play recovery, refills only once playback gets well past the resume point', async () => {
    render();
    await flush();
    act(() => last().onReady());
    currentTime = 10;
    act(() => last().onRetry());
    await flush();
    expect(last().attempt()).toBe(1);

    act(() => last().onReady());
    expect(last().attempt()).toBe(1);
    currentTime = 12;
    video.dispatchEvent(new Event('timeupdate'));
    expect(last().attempt()).toBe(1);
    currentTime = 15.5;
    video.dispatchEvent(new Event('timeupdate'));
    expect(last().attempt()).toBe(0);
  });

  it('does not report a background neighbor failure to Sentry', async () => {
    render('next');
    await flush();
    act(() => last().onError('media_error'));
    expect(captureException).not.toHaveBeenCalled();
  });

  it('reports the final failure to Sentry with reason, media and network state', async () => {
    vi.stubGlobal('navigator', { onLine: false, connection: { effectiveType: '3g' } });
    render();
    await flush();
    act(() => last().onError('watchdog'));
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({
      reason: 'watchdog',
      platform: 'web',
      mode: 'hls',
      role: 'active',
      attempt: 0,
      online: false,
      connection: '3g',
      url: playback.hlsUrl,
    });
  });
});
