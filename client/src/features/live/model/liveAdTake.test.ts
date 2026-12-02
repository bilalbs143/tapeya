import { describe, expect, it } from 'vitest';

import {
  breakMaxHoldMs,
  DEFAULT_BREAK_MAX_HOLD_MS,
  isBreakSkippable,
  resolveBreakPlayback,
  toLiveAdTake,
} from './liveAdTake';

const overlayWire = {
  id: 501,
  mode: 'overlay' as const,
  status: 'live',
  presentation: null,
  note: null,
  started_at: '2026-11-24T10:00:00+00:00',
  ended_at: null,
  campaign_id: 12,
  creative_id: 34,
  post_id: 90,
  surface: 'live_overlay' as const,
  sponsorship: {
    is_sponsored: true,
    campaign_id: 12,
    creative_id: 34,
    disclosure_label: 'Sponsored',
    title: 'Match Day Kit',
    cta: { label: 'Shop Now', url: 'https://example.com/kit', type: 'url' as const },
    brand: { name: 'Tapeya Sports', logo_url: 'https://cdn.example/logo.png', partner_id: 3 },
  },
  creative: {
    id: 34,
    post_id: 90,
    type: 'image',
    body: 'Match Day Kit',
    cover_url: 'https://cdn.example/cover.jpg',
    media: [{ id: 1, kind: 'image', url: 'https://cdn.example/kit.jpg', width: 800, height: 800, sort_order: 0 }],
    playback: null,
  },
};

const breakVideoWire = {
  ...overlayWire,
  id: 502,
  mode: 'break' as const,
  surface: 'live_break' as const,
  presentation: { allow_skip: true },
  creative: {
    id: 55,
    post_id: 91,
    type: 'video',
    body: 'Pepsi Mid-Roll',
    cover_url: 'https://cdn.example/poster.jpg',
    media: [],
    playback: {
      type: 'hls',
      url: 'https://cdn.example/ad/master.m3u8',
      hls_url: 'https://cdn.example/ad/master.m3u8',
      poster_url: 'https://cdn.example/poster.jpg',
      is_processed: true,
    },
  },
};

describe('toLiveAdTake', () => {
  it('maps an overlay take for the watch chrome', () => {
    const take = toLiveAdTake(overlayWire);
    expect(take).toMatchObject({
      id: 501,
      mode: 'overlay',
      surface: 'live_overlay',
      brandName: 'Tapeya Sports',
      brandLogoUrl: 'https://cdn.example/logo.png',
      creative: {
        id: 34,
        imageUrl: 'https://cdn.example/kit.jpg',
        videoUrl: null,
        hlsUrl: null,
      },
      sponsorship: {
        campaignId: 12,
        creativeId: 34,
        title: 'Match Day Kit',
        cta: { label: 'Shop Now', url: 'https://example.com/kit', type: 'url' },
        brand: {
          name: 'Tapeya Sports',
          logoUrl: 'https://cdn.example/logo.png',
          partnerId: 3,
          title: null,
          disclosureLabel: null,
          cta: null,
        },
      },
    });
  });

  it('maps break video playback urls', () => {
    const take = toLiveAdTake(breakVideoWire);
    expect(take).not.toBeNull();
    if (!take) return;
    expect(take).toMatchObject({
      mode: 'break',
      surface: 'live_break',
      creative: {
        type: 'video',
        hlsUrl: 'https://cdn.example/ad/master.m3u8',
        videoUrl: null,
        posterUrl: 'https://cdn.example/poster.jpg',
      },
    });
    expect(resolveBreakPlayback(take.creative)).toEqual({
      url: 'https://cdn.example/ad/master.m3u8',
      mode: 'hls',
    });
  });

  it('defaults surface from mode when the wire omits it', () => {
    const withoutSurface = { ...overlayWire, surface: undefined };
    expect(toLiveAdTake(withoutSurface)?.surface).toBe('live_overlay');
    expect(toLiveAdTake({ ...withoutSurface, mode: 'break' })?.surface).toBe('live_break');
  });

  it('returns null without a sponsored envelope', () => {
    expect(toLiveAdTake({ ...overlayWire, sponsorship: null })).toBeNull();
    expect(
      toLiveAdTake({ ...overlayWire, sponsorship: { is_sponsored: false, campaign_id: 1, creative_id: 2 } })
    ).toBeNull();
  });
});

describe('isBreakSkippable', () => {
  it('reads presentation flags', () => {
    expect(isBreakSkippable(null)).toBe(false);
    expect(isBreakSkippable({ allow_skip: true })).toBe(true);
    expect(isBreakSkippable({ skippable: true })).toBe(true);
    expect(isBreakSkippable({ position: 'bottom' })).toBe(false);
  });
});

describe('breakMaxHoldMs', () => {
  it('defaults to 90s and honors presentation caps', () => {
    expect(breakMaxHoldMs(null)).toBe(DEFAULT_BREAK_MAX_HOLD_MS);
    expect(breakMaxHoldMs({ max_hold_seconds: 45 })).toBe(45_000);
    expect(breakMaxHoldMs({ max_hold_ms: 12_000 })).toBe(12_000);
  });
});
