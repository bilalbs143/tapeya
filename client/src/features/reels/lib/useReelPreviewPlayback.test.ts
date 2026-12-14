// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.hoisted(() => vi.fn());
vi.mock('@/shared/config/sentry', () => ({ captureException }));

import { playWithin, REEL_PREVIEW_STALL_MS, useReelPreviewPlayback } from './useReelPreviewPlayback';

type FakeVideo = HTMLVideoElement & { setReadyState: (n: number) => void; setPaused: (p: boolean) => void };

function makeVideo(play: () => Promise<void> = () => Promise.resolve()): FakeVideo {
  const video = document.createElement('video') as FakeVideo;
  let readyState = 0;
  let paused = true;
  Object.defineProperty(video, 'readyState', { configurable: true, get: () => readyState });
  Object.defineProperty(video, 'paused', { configurable: true, get: () => paused });
  video.setReadyState = (n) => {
    readyState = n;
  };
  video.setPaused = (p) => {
    paused = p;
  };
  video.play = vi.fn(play);
  video.pause = vi.fn();
  video.load = vi.fn();
  return video;
}

// Stable per video, like the app's useRef — a fresh object per render would re-run effects.
const refs = new WeakMap<HTMLVideoElement, { current: HTMLVideoElement }>();
function refFor(video: HTMLVideoElement) {
  let ref = refs.get(video);
  if (!ref) {
    ref = { current: video };
    refs.set(video, ref);
  }
  return ref;
}

const file = new File(['x'], 'clip.mov', { type: 'video/quicktime' });

function renderPreview(video: HTMLVideoElement, url = 'blob:a', active = true) {
  return renderHook(
    ({ u, a }: { u: string | null; a: boolean }) =>
      useReelPreviewPlayback({ videoRef: refFor(video), url: u, active: a, file }),
    { initialProps: { u: url, a: active } }
  );
}

describe('useReelPreviewPlayback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    captureException.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls play() immediately and on each readiness event (no loadeddata dependency)', () => {
    const video = makeVideo();
    renderPreview(video);
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(video.load).not.toHaveBeenCalled();

    video.dispatchEvent(new Event('loadedmetadata'));
    video.dispatchEvent(new Event('canplay'));
    expect(video.play).toHaveBeenCalledTimes(3);
    expect(video.muted).toBe(true);
    expect(video.getAttribute('webkit-playsinline')).toBe('');
  });

  it('does not touch the video while inactive', () => {
    const video = makeVideo();
    renderPreview(video, 'blob:a', false);
    expect(video.play).not.toHaveBeenCalled();
  });

  it('reports failed when no frame decodes before the stall timeout', () => {
    const video = makeVideo();
    const { result } = renderPreview(video);
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    expect(result.current.issue).toBe('failed');
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({
      reason: 'no_frame_timeout',
      mime: 'video/quicktime',
      extension: 'mov',
    });
  });

  it('reports failed immediately on a media error', () => {
    const video = makeVideo();
    const { result } = renderPreview(video);
    act(() => {
      video.dispatchEvent(new Event('error'));
    });
    expect(result.current.issue).toBe('failed');
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({ reason: 'media_error' });
  });

  it('reports blocked (not failed) when a frame shows but playback never starts', () => {
    const video = makeVideo(() => Promise.reject(new DOMException('nope', 'NotAllowedError')));
    const { result } = renderPreview(video);
    video.setReadyState(2);
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    expect(result.current.issue).toBe('blocked');
    expect(captureException).not.toHaveBeenCalled();
  });

  it('stays clear once playback starts', () => {
    const video = makeVideo();
    const { result } = renderPreview(video);
    act(() => {
      video.setPaused(false);
      video.dispatchEvent(new Event('playing'));
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS * 2);
    });
    expect(result.current.issue).toBeNull();
  });

  it('reports a failing file to Sentry once, even when the preview step is re-entered', () => {
    const video = makeVideo();
    const { rerender } = renderPreview(video);
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    rerender({ u: 'blob:a', a: false });
    rerender({ u: 'blob:a', a: true });
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it('clears the issue for a newly picked file', () => {
    const video = makeVideo();
    const { result, rerender } = renderPreview(video);
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    expect(result.current.issue).toBe('failed');
    rerender({ u: 'blob:b', a: true });
    expect(result.current.issue).toBeNull();
  });

  it('retryFromTap reloads an errored element, plays without pausing, and clears once playing', () => {
    const video = makeVideo();
    const { result } = renderPreview(video);
    act(() => {
      video.dispatchEvent(new Event('error'));
    });
    act(() => {
      result.current.retryFromTap();
    });
    expect(video.load).toHaveBeenCalledTimes(1);
    expect(video.pause).not.toHaveBeenCalled();
    // Panel stays until playback really starts.
    expect(result.current.issue).toBe('failed');
    act(() => {
      video.setPaused(false);
      video.dispatchEvent(new Event('playing'));
    });
    expect(result.current.issue).toBeNull();
  });

  it('retryFromTap re-arms detection: a frame but no playback flips failed to blocked', () => {
    const video = makeVideo(() => Promise.reject(new DOMException('nope', 'NotAllowedError')));
    const { result } = renderPreview(video);
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    expect(result.current.issue).toBe('failed');
    act(() => {
      result.current.retryFromTap();
    });
    video.setReadyState(2);
    act(() => {
      vi.advanceTimersByTime(REEL_PREVIEW_STALL_MS);
    });
    expect(result.current.issue).toBe('blocked');
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it('a new File identity for the same URL does not restart playback', () => {
    const video = makeVideo();
    const { rerender } = renderHook(
      ({ f }: { f: File }) => useReelPreviewPlayback({ videoRef: refFor(video), url: 'blob:a', active: true, file: f }),
      { initialProps: { f: file } }
    );
    rerender({ f: new File(['x'], 'clip.mov', { type: 'video/quicktime' }) });
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(video.pause).not.toHaveBeenCalled();
  });

  it('pauses and stops listening on unmount', () => {
    const video = makeVideo();
    const { unmount } = renderPreview(video);
    unmount();
    expect(video.pause).toHaveBeenCalled();
    video.dispatchEvent(new Event('canplay'));
    expect(video.play).toHaveBeenCalledTimes(1);
  });
});

describe('playWithin', () => {
  it('resolves after the timeout when play() never settles', async () => {
    vi.useFakeTimers();
    const video = makeVideo(() => new Promise<void>(() => {}));
    let done = false;
    void playWithin(video, 1_500).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(1_500);
    expect(done).toBe(true);
    vi.useRealTimers();
  });

  it('resolves when play() rejects', async () => {
    const video = makeVideo(() => Promise.reject(new Error('x')));
    await expect(playWithin(video, 10_000)).resolves.toBeUndefined();
  });
});
