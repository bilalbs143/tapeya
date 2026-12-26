import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { resetAdMetricsSessionForTests } from '../lib/adMetricsSession';
import type { VodAdSlot } from '../model/vodAd';
import { VodOverlayBanner } from './VodOverlayBanner';

const enqueueAdEvent = vi.hoisted(() => vi.fn());
const openAdCta = vi.hoisted(() => vi.fn());
vi.mock('../lib/adEventQueue', () => ({ enqueueAdEvent }));
vi.mock('../lib/openAdCta', () => ({ openAdCta }));

function overlaySlot(): VodAdSlot {
  return {
    surface: 'highlight_overlay',
    sponsorship: {
      campaignId: 1,
      creativeId: 3,
      disclosureLabel: 'Sponsored',
      title: 'Banner',
      cta: { label: 'Learn More', url: 'https://example.com/x', type: 'url' },
      brand: { name: 'Brand', logoUrl: null, partnerId: null, title: null, disclosureLabel: null, cta: null },
    },
    creative: {
      id: 3,
      type: 'image',
      body: null,
      imageUrl: 'https://cdn.example/banner.jpg',
      videoUrl: null,
      hlsUrl: null,
      posterUrl: null,
    },
    brandName: 'Brand',
    brandLogoUrl: null,
  };
}

describe('VodOverlayBanner', () => {
  beforeEach(() => {
    enqueueAdEvent.mockClear();
    openAdCta.mockClear();
    resetAdMetricsSessionForTests();
  });

  it('shows a Sponsored disclosure on the strip', () => {
    renderWithProviders(<VodOverlayBanner slot={overlaySlot()} />);
    expect(screen.getByText('Sponsored')).toBeInTheDocument();
  });

  it('opens the CTA on a second tap after the click metric was already recorded', () => {
    renderWithProviders(<VodOverlayBanner slot={overlaySlot()} />);
    const cta = screen.getByRole('button', { name: 'Learn More' });
    fireEvent.click(cta);
    fireEvent.click(cta);
    expect(openAdCta).toHaveBeenCalledTimes(2);
    expect(enqueueAdEvent.mock.calls.filter(([e]) => (e as { type: string }).type === 'click')).toHaveLength(1);
  });
});
