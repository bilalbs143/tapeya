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

const eventTypes = () => enqueueAdEvent.mock.calls.map(([event]) => (event as { type: string }).type);

describe('LiveBreakAd', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    enqueueAdEvent.mockClear();
    resetAdMetricsSessionForTests();
  });
  afterEach(() => vi.useRealTimers());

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
});
