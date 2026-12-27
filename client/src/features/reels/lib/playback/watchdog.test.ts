// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ATTACH_IDLE_TIMEOUT_MS, ATTACH_MAX_ATTEMPT_MS, MAX_ATTACH_RETRIES, RETRY_BACKOFF_MS } from './attachContract';
import { armActiveAttachWatchdog, createMediaErrorRecovery } from './watchdog';

type FakeVideo = HTMLVideoElement & { setReadyState: (n: number) => void; setBufferedEnd: (n: number) => void };

function makeVideo(): FakeVideo {
  const video = document.createElement('video') as FakeVideo;
  let readyState = 0;
  let end = 0;
  Object.defineProperty(video, 'readyState', { configurable: true, get: () => readyState });
  Object.defineProperty(video, 'buffered', {
    configurable: true,
    get: () => ({ length: end > 0 ? 1 : 0, start: () => 0, end: () => end }),
  });
  video.setReadyState = (n) => {
    readyState = n;
  };
  video.setBufferedEnd = (n) => {
    end = n;
  };
  return video;
}

function arm(
  video: HTMLVideoElement,
  attempt = 0,
  role: 'active' | 'next' = 'active',
  ready = () => false,
  downloadProgress?: () => string
) {
  const onRetry = vi.fn();
  const onError = vi.fn();
  const stop = armActiveAttachWatchdog({
    video,
    role,
    attempt: () => attempt,
    cancelled: () => false,
    isReady: ready,
    downloadProgress,
    onRetry,
    onError,
  });
  return { onRetry, onError, stop };
}

describe('armActiveAttachWatchdog', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('retries after the idle window with no progress', () => {
    const { onRetry, onError } = arm(makeVideo());
    vi.advanceTimersByTime(ATTACH_IDLE_TIMEOUT_MS - 500);
    expect(onRetry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('does not tear down a slow load that keeps making progress (until the hard cap)', () => {
    const video = makeVideo();
    const { onRetry } = arm(video);
    for (let t = 1000; t < ATTACH_MAX_ATTEMPT_MS; t += 1000) {
      vi.advanceTimersByTime(1000);
      video.dispatchEvent(new Event('progress'));
    }
    expect(onRetry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('counts buffered / readyState growth as progress', () => {
    const video = makeVideo();
    const { onRetry } = arm(video);
    vi.advanceTimersByTime(ATTACH_IDLE_TIMEOUT_MS - 1000);
    video.setReadyState(1);
    vi.advanceTimersByTime(3000);
    video.setBufferedEnd(1.5);
    vi.advanceTimersByTime(1000);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('never tears down an hls.js download while bytes keep arriving, even past the cap', () => {
    let bytes = 0;
    const { onRetry } = arm(makeVideo(), 0, 'active', undefined, () => `1:${bytes}`);
    for (let t = 0; t < ATTACH_MAX_ATTEMPT_MS * 3; t += 2000) {
      bytes += 10_000;
      vi.advanceTimersByTime(2000);
    }
    expect(onRetry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(ATTACH_IDLE_TIMEOUT_MS);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('fails instead of retrying once the budget is spent', () => {
    const { onRetry, onError } = arm(makeVideo(), MAX_ATTACH_RETRIES);
    vi.advanceTimersByTime(ATTACH_IDLE_TIMEOUT_MS);
    expect(onRetry).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('watchdog');
  });

  it('stays quiet once ready, for neighbors, and after stop()', () => {
    const ready = arm(makeVideo(), 0, 'active', () => true);
    const neighbor = arm(makeVideo(), 0, 'next');
    const stopped = arm(makeVideo());
    stopped.stop();
    vi.advanceTimersByTime(ATTACH_MAX_ATTEMPT_MS * 2);
    for (const w of [ready, neighbor, stopped]) {
      expect(w.onRetry).not.toHaveBeenCalled();
      expect(w.onError).not.toHaveBeenCalled();
    }
  });
});

describe('createMediaErrorRecovery', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('retries after a back-off while budget remains, once per attach', () => {
    const onRetry = vi.fn();
    const onError = vi.fn();
    const r = createMediaErrorRecovery({ attempt: () => 1, cancelled: () => false, onRetry, onError });
    r.handle();
    r.handle();
    vi.advanceTimersByTime(RETRY_BACKOFF_MS * 2 - 1);
    expect(onRetry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('fails with media_error when the budget is spent', () => {
    const onRetry = vi.fn();
    const onError = vi.fn();
    createMediaErrorRecovery({ attempt: () => MAX_ATTACH_RETRIES, cancelled: () => false, onRetry, onError }).handle();
    expect(onError).toHaveBeenCalledWith('media_error');
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('reads the attempt live at error time (budget refilled after a first frame)', () => {
    let used = MAX_ATTACH_RETRIES;
    const onRetry = vi.fn();
    const onError = vi.fn();
    const r = createMediaErrorRecovery({ attempt: () => used, cancelled: () => false, onRetry, onError });
    used = 0;
    r.handle();
    vi.advanceTimersByTime(RETRY_BACKOFF_MS);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('dispose cancels a pending retry', () => {
    const onRetry = vi.fn();
    const r = createMediaErrorRecovery({ attempt: () => 0, cancelled: () => false, onRetry, onError: vi.fn() });
    r.handle();
    r.dispose();
    vi.advanceTimersByTime(RETRY_BACKOFF_MS * 10);
    expect(onRetry).not.toHaveBeenCalled();
  });
});
