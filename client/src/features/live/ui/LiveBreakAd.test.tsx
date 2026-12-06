import { StrictMode } from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetAdMetricsSessionForTests } from '@/features/ads/lib/adMetricsSession';

import { renderWithProviders } from '@/test/renderWithProviders';

import { DEFAULT_BREAK_MAX_HOLD_MS, type LiveAdTake, toLiveAdTake } from '../model/liveAdTake';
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

function videoBreak(presentation: Record<string, unknown> | null = null): LiveAdTake {
  const take = toLiveAdTake({
    id: 888,
    mode: 'break',
    presentation,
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
    vi.useFakeTimers();
    enqueueAdEvent.mockClear();
    resetAdMetricsSessionForTests();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows a visible Sponsored disclosure', () => {
    renderWithProviders(<LiveBreakAd take={imageBreak()} onFinished={vi.fn()} />);
    expect(screen.getByText('Sponsored')).toBeInTheDocument();
  });

  it('survives StrictMode effect replay and logs one impression', () => {
    const onFinished = vi.fn();
    renderWithProviders(
      <StrictMode>
        <LiveBreakAd take={imageBreak()} onFinished={onFinished} />
      </StrictMode>
    );

    expect(screen.getByRole('region', { name: /Sponsored: Half-time/ })).toBeInTheDocument();
    expect(onFinished).not.toHaveBeenCalled();
    expect(eventTypes()).toEqual(['impression']);
  });

  it('returns to live after the max hold without recording a skip', () => {
    const onFinished = vi.fn();
    renderWithProviders(<LiveBreakAd take={imageBreak()} onFinished={onFinished} />);

    act(() => vi.advanceTimersByTime(DEFAULT_BREAK_MAX_HOLD_MS));

    expect(onFinished).toHaveBeenCalledOnce();
    expect(onFinished).toHaveBeenCalledWith(777);
    expect(eventTypes()).toEqual(['impression']);
  });

  it('records nothing extra when the producer ends the take (unmount)', () => {
    const onFinished = vi.fn();
    const { unmount } = renderWithProviders(<LiveBreakAd take={imageBreak()} onFinished={onFinished} />);
    unmount();

    expect(onFinished).not.toHaveBeenCalled();
    expect(eventTypes()).toEqual(['impression']);
  });

  it('records a skip when the viewer skips', () => {
    const onFinished = vi.fn();
    renderWithProviders(<LiveBreakAd take={imageBreak({ allow_skip: true })} onFinished={onFinished} />);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onFinished).toHaveBeenCalledWith(777);
    expect(eventTypes()).toEqual(['impression', 'skip']);
  });

  it('falls back to muted Tap for Sound when unmuted autoplay is blocked', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValueOnce(new Error('autoplay'))
      .mockResolvedValue(undefined);

    renderWithProviders(<LiveBreakAd take={videoBreak()} onFinished={vi.fn()} />);

    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: /Tap for Sound/i })).toBeInTheDocument();
    const video = document.querySelector('video');
    expect(video?.muted).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Tap for Sound/i }));
    expect(screen.queryByRole('button', { name: /Tap for Sound/i })).not.toBeInTheDocument();
    expect(video?.muted).toBe(false);
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
  });

  it('records complete when the video ends', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const onFinished = vi.fn();
    renderWithProviders(<LiveBreakAd take={videoBreak()} onFinished={onFinished} />);

    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });

    const video = document.querySelector('video');
    if (!(video instanceof HTMLVideoElement)) throw new Error('expected video element');
    fireEvent.ended(video);

    expect(onFinished).toHaveBeenCalledWith(888);
    expect(eventTypes()).toEqual(['impression', 'complete']);
  });

  it('falls back to the still image when video playback fails', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('fail'));
    renderWithProviders(<LiveBreakAd take={videoBreak()} onFinished={vi.fn()} />);

    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });

    const video = document.querySelector('video');
    if (video) fireEvent.error(video);

    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelector('video')).toBeNull();
    expect(document.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example/poster.jpg');
  });

  it('records a view after 3s watched', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    renderWithProviders(<LiveBreakAd take={videoBreak()} onFinished={vi.fn()} />);

    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
      await Promise.resolve();
    });

    const video = document.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 3.2 });
    Object.defineProperty(video, 'duration', { configurable: true, get: () => 30 });
    fireEvent.timeUpdate(video);

    expect(eventTypes()).toEqual(['impression', 'view']);
  });
});
