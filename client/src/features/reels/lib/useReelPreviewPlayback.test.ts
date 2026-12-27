// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

const captureException = vi.hoisted(() => vi.fn());
const readable = vi.hoisted(() => vi.fn(async () => true));
vi.mock('@/shared/config/sentry', () => ({ captureException }));
vi.mock('./reelVideoFormats', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isVideoFileReadable: readable,
}));

import { REEL_PREVIEW_STALL_MS, useReelPreviewPlayback } from './useReelPreviewPlayback';

type FakeVideo = HTMLVideoElement & {
  play: Mock<() => Promise<void>>;
  pause: Mock<() => void>;
  load: Mock<() => void>;
  setReadyState: (n: number) => void;
  setPaused: (p: boolean) => void;
};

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

/** Simulate the element actually starting playback. */
function startPlaying(video: FakeVideo) {
  act(() => {
    video.setReadyState(HTMLMediaElement.HAVE_ENOUGH_DATA);
    video.setPaused(false);
    video.dispatchEvent(new Event('playing'));
  });
}

// Stable per video, like the app's useRef: a fresh object per render would re-run effects.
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

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Let the file-readable check settle. */
async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

describe('useReelPreviewPlayback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    captureException.mockClear();
    readable.mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('plays', () => {
    it('plays muted and inline once the preview shows', () => {
      const video = makeVideo();
      renderPreview(video);
      expect(video.play).toHaveBeenCalledTimes(1);
      expect(video.muted).toBe(true);
      expect(video.getAttribute('webkit-playsinline')).toBe('');
      expect(video.load).not.toHaveBeenCalled();
    });

    it('does not fail when autoplay is refused but a frame decoded (iOS Low Power Mode)', async () => {
      const video = makeVideo(() => Promise.reject(new DOMException('nope', 'NotAllowedError')));
      const { result } = renderPreview(video);
      video.setReadyState(HTMLMediaElement.HAVE_CURRENT_DATA);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(REEL_PREVIEW_STALL_MS * 2);
      });
      expect(result.current.issue).toBeNull();
      expect(captureException).not.toHaveBeenCalled();
    });
  });

  describe('fails only when no frame decodes', () => {
    it('fails and reports after the stall timeout with no frame', async () => {
      const video = makeVideo();
      const { result } = renderPreview(video);
      advance(REEL_PREVIEW_STALL_MS);
      expect(result.current.issue).toBe('failed');
      await flush();
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException.mock.calls[0]?.[1]).toMatchObject({
        reason: 'no_frame_timeout',
        mime: 'video/quicktime',
        extension: 'mov',
      });
    });

    it('fails immediately on a media error', async () => {
      const video = makeVideo();
      const { result } = renderPreview(video);
      act(() => {
        video.dispatchEvent(new Event('error'));
      });
      expect(result.current.issue).toBe('failed');
      await flush();
      expect(captureException.mock.calls[0]?.[1]).toMatchObject({ reason: 'media_error' });
    });

    it('says the file is unreadable when the phone no longer shares it', async () => {
      readable.mockResolvedValue(false);
      const video = makeVideo();
      const { result, rerender } = renderPreview(video);
      act(() => {
        video.dispatchEvent(new Event('error'));
      });
      await flush();
      expect(result.current.issue).toBe('unreadable');
      expect((captureException.mock.calls[0]?.[0] as Error).message).toBe(
        'Reel preview could not read the picked video'
      );
      rerender({ u: 'blob:b', a: true });
      expect(result.current.issue).toBeNull();
    });

    it('never fails once playback has started', () => {
      const video = makeVideo();
      const { result } = renderPreview(video);
      startPlaying(video);
      advance(REEL_PREVIEW_STALL_MS * 2);
      expect(result.current.issue).toBeNull();
    });

    it('clears the failure for a newly picked file', () => {
      const video = makeVideo();
      const { result, rerender } = renderPreview(video);
      advance(REEL_PREVIEW_STALL_MS);
      expect(result.current.issue).toBe('failed');
      rerender({ u: 'blob:b', a: true });
      expect(result.current.issue).toBeNull();
    });

    it('reports a failing file once, even when the preview step is re-entered', async () => {
      const video = makeVideo();
      const { rerender } = renderPreview(video);
      advance(REEL_PREVIEW_STALL_MS);
      rerender({ u: 'blob:a', a: false });
      rerender({ u: 'blob:a', a: true });
      advance(REEL_PREVIEW_STALL_MS);
      await flush();
      expect(captureException).toHaveBeenCalledTimes(1);
    });
  });

  describe('Try Again', () => {
    it('reloads an errored element, plays without pausing, and clears once playing', () => {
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
      expect(result.current.issue).toBe('failed');

      startPlaying(video);
      expect(result.current.issue).toBeNull();
    });
  });

  describe('lifecycle', () => {
    it('leaves the video alone while inactive', () => {
      const video = makeVideo();
      renderPreview(video, 'blob:a', false);
      expect(video.play).not.toHaveBeenCalled();
    });

    it('pauses when the preview leaves', () => {
      const video = makeVideo();
      const { rerender } = renderPreview(video);
      rerender({ u: 'blob:a', a: false });
      expect(video.pause).toHaveBeenCalled();
    });

    it('does not restart playback for a new File object with the same URL', () => {
      const video = makeVideo();
      const { rerender } = renderHook(
        ({ f }: { f: File }) =>
          useReelPreviewPlayback({ videoRef: refFor(video), url: 'blob:a', active: true, file: f }),
        { initialProps: { f: file } }
      );
      rerender({ f: new File(['x'], 'clip.mov', { type: 'video/quicktime' }) });
      expect(video.play).toHaveBeenCalledTimes(1);
      expect(video.pause).not.toHaveBeenCalled();
    });
  });
});
