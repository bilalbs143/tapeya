import { StrictMode } from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetAdMetricsSessionForTests } from '@/features/ads/lib/adMetricsSession';

import { renderWithProviders } from '@/test/renderWithProviders';

import { type LiveAdTake, toLiveAdTake } from '../model/liveAdTake';
import { LiveBreakAd } from './LiveBreakAd';

const enqueueAdEvent = vi.hoisted(() => vi.fn());
vi.mock('@/features/ads/lib/adEventQueue', () => ({ enqueueAdEvent }));

function imageBreak(presentation: Record<string, unknown> | null = null): LiveAdTake {
  const take = toLiveAdTake({
    id: 777,
    mode: 'break',
    presentation,
    sponsorship: {
      is_sponsored: true,
      campaign_id: 12,
      creative_id: 34,
      disclosure_label: 'Sponsored',
      title: 'Half-time',
      cta: null,
      brand: { name: 'Brand', logo_url: null, partner_id: null },
    },
    creative: { id: 34, type: 'image', cover_url: 'https://cdn.example/a.jpg', media: [], playback: null },
  });
  if (!take) throw new Error('fixture did not parse');
  return take;
}

function videoBreak(): LiveAdTake {
  const take = toLiveAdTake({
    id: 888,
    mode: 'break',
    sponsorship: {
      is_sponsored: true,
      campaign_id: 12,
      creative_id: 55,
      disclosure_label: 'Sponsored',
      title: 'Mid-roll',
      cta: null,
      brand: { name: 'Brand', logo_url: null, partner_id: null },
    },
    creative: {
      id: 55,
      type: 'video',
      cover_url: 'https://cdn.example/poster.jpg',
      media: [],
      playback: {
        type: 'video',
        url: 'https://cdn.example/ad.mp4',
        poster_url: 'https://cdn.example/poster.jpg',
        hls_url: null,
        is_processed: true,
      },
    },
  });
  if (!take) throw new Error('fixture did not parse');
  return take;
}

const eventTypes = () => enqueueAdEvent.mock.calls.map(([event]) => (event as { type: string }).type);

describe('LiveBreakAd', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'requestAnimationFrame', 'performance'] });
    enqueueAdEvent.mockClear();
    resetAdMetricsSessionForTests();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows a visible Sponsored disclosure', () => {
    renderWithProviders(<LiveBreakAd take={imageBreak()} />);
    expect(screen.getByText('Sponsored')).toBeInTheDocument();
  });

  it('survives StrictMode effect replay and logs one impression', () => {
    renderWithProviders(
      <StrictMode>
        <LiveBreakAd take={imageBreak()} />
      </StrictMode>
    );
    expect(eventTypes()).toEqual(['impression']);
  });

  it('does not offer Skip to viewers', () => {
    renderWithProviders(<LiveBreakAd take={imageBreak({ allow_skip: true })} />);
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
  });

  async function mountVideo() {
    const view = renderWithProviders(<LiveBreakAd take={videoBreak()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    const video = document.querySelector('video');
    if (!(video instanceof HTMLVideoElement)) throw new Error('expected video element');
    expect(eventTypes()).toEqual(['impression']);
    return { video, view };
  }

  it('records first_frame played on first frame', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { video } = await mountVideo();
    await act(async () => {
      fireEvent.playing(video);
    });
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
    expect(enqueueAdEvent.mock.calls[1]?.[0]).toMatchObject({
      type: 'first_frame',
      meta: expect.objectContaining({ outcome: 'played', time_to_first_frame_ms: expect.any(Number) }),
    });
  });

  it('does not rebuild the player when a structurally equal take object arrives', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { video, view } = await mountVideo();
    const playsAfterMount = play.mock.calls.length;
    await act(async () => {
      fireEvent.playing(video);
    });
    view.rerender(<LiveBreakAd take={videoBreak()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });
    expect(play.mock.calls.length).toBe(playsAfterMount);
  });

  it('records first_frame failed when playback fails', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('fail'));
    renderWithProviders(<LiveBreakAd take={videoBreak()} />);
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
    expect(enqueueAdEvent.mock.calls[1]?.[0]).toMatchObject({
      type: 'first_frame',
      meta: expect.objectContaining({ outcome: 'failed' }),
    });
  });

  it('records first_frame not_started when the wall unmounts before first frame', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { view } = await mountVideo();
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    view.unmount();
    expect(eventTypes()).toEqual(['impression', 'first_frame']);
    expect(enqueueAdEvent.mock.calls[1]?.[0]).toMatchObject({
      type: 'first_frame',
      meta: expect.objectContaining({ outcome: 'not_started' }),
    });
  });

  it('records complete and replays when the video ends', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { video } = await mountVideo();
    await act(async () => {
      fireEvent.playing(video);
    });
    const playsBeforeEnd = play.mock.calls.length;
    fireEvent.ended(video);
    expect(eventTypes()).toEqual(['impression', 'first_frame', 'complete']);
    expect(play.mock.calls.length).toBeGreaterThan(playsBeforeEnd);
  });

  it('records a view after 3s watched', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { video } = await mountVideo();
    await act(async () => {
      fireEvent.playing(video);
    });
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 3.2 });
    Object.defineProperty(video, 'duration', { configurable: true, get: () => 30 });
    fireEvent.timeUpdate(video);
    expect(eventTypes()).toEqual(['impression', 'first_frame', 'view']);
    expect(enqueueAdEvent.mock.calls[2]?.[0]).toMatchObject({
      type: 'view',
      meta: expect.objectContaining({ time_to_first_frame_ms: expect.any(Number) }),
    });
  });
});
