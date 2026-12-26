import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { resetAdMetricsSessionForTests } from '../lib/adMetricsSession';
import type { VodAdSlot } from '../model/vodAd';
import { VodPrerollWall } from './VodPrerollWall';

const enqueueAdEvent = vi.hoisted(() => vi.fn());
vi.mock('../lib/adEventQueue', () => ({ enqueueAdEvent }));

function videoSlot(): VodAdSlot {
  return {
    surface: 'highlight_preroll',
    sponsorship: {
      campaignId: 1,
      creativeId: 9,
      disclosureLabel: 'Sponsored',
      title: 'Pre-roll',
      cta: { label: 'Shop', url: 'https://example.com', type: 'url' },
      brand: { name: 'Brand', logoUrl: null, partnerId: null, title: null, disclosureLabel: null, cta: null },
    },
    creative: {
      id: 9,
      type: 'video',
      body: null,
      imageUrl: null,
      videoUrl: 'https://cdn.example/ad.mp4',
      hlsUrl: null,
      posterUrl: 'https://cdn.example/poster.jpg',
    },
    brandName: 'Brand',
    brandLogoUrl: null,
  };
}

const eventTypes = () => enqueueAdEvent.mock.calls.map(([event]) => (event as { type: string }).type);

describe('VodPrerollWall', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'requestAnimationFrame', 'performance'] });
    enqueueAdEvent.mockClear();
    resetAdMetricsSessionForTests();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('does not record a view before 3s of watched time', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={vi.fn()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    const video = document.querySelector('video');
    if (!(video instanceof HTMLVideoElement)) throw new Error('expected video');
    await act(async () => {
      fireEvent.playing(video);
    });
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 1 });
    Object.defineProperty(video, 'duration', { configurable: true, get: () => 30 });
    fireEvent.timeUpdate(video);
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
  });

  it('records first_frame played outcome', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={vi.fn()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    const video = document.querySelector('video');
    if (!(video instanceof HTMLVideoElement)) throw new Error('expected video');
    await act(async () => {
      fireEvent.playing(video);
    });
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
    expect(enqueueAdEvent.mock.calls[1]?.[0]).toMatchObject({
      type: 'first_frame',
      meta: expect.objectContaining({ outcome: 'played', time_to_first_frame_ms: expect.any(Number) }),
    });
  });

  it('records first_frame not_started when unmounted before first frame', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { unmount } = renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={vi.fn()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    expect(eventTypes()).toEqual(['impression']);
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    unmount();
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
    expect(enqueueAdEvent.mock.calls[1]?.[0]).toMatchObject({
      type: 'first_frame',
      meta: expect.objectContaining({ outcome: 'not_started' }),
    });
  });

  it('records first_frame failed when playback fails', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('fail'));
    const onFinished = vi.fn();
    renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={onFinished} />);
    // Flush the player's rAF only — runOnlyPendingTimersAsync would also fire the hold timer.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
    expect(enqueueAdEvent.mock.calls[1]?.[0]).toMatchObject({
      type: 'first_frame',
      meta: expect.objectContaining({ outcome: 'failed' }),
    });
    expect(onFinished).toHaveBeenCalledWith('error');
  });

  it('records an impression for each mount even with the same creative', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { unmount } = renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={vi.fn()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    expect(eventTypes().filter((t) => t === 'impression')).toHaveLength(1);
    unmount();

    renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={vi.fn()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    expect(eventTypes().filter((t) => t === 'impression')).toHaveLength(2);
  });

  it('does not rebuild the player for a structurally equal slot object', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const onFinished = vi.fn();
    const { rerender } = renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={onFinished} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    const plays = play.mock.calls.length;
    rerender(<VodPrerollWall slot={videoSlot()} onFinished={onFinished} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    expect(play.mock.calls.length).toBe(plays);
  });

  it('shows a poster while the video boots', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    renderWithProviders(<VodPrerollWall slot={videoSlot()} onFinished={vi.fn()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    expect(document.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example/poster.jpg');
    expect(screen.getByRole('region', { name: /Sponsored: Pre-roll/ })).toBeInTheDocument();
  });
});
