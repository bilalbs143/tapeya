import type { AdCreative } from 'src/app/services/ad/ad-creative.service';

import { creativeMediaLabel, liveTakeCreativeOptions, preferredModeForCreative } from './live-ad-take-mode.function';

function creative(partial: { id?: number; name?: string; postType?: string | null; surfaces?: string[] }): AdCreative {
  return {
    id: partial.id ?? 1,
    campaign_id: 1,
    post_id: 10,
    name: partial.name ?? 'Ad',
    cta_label: 'Go',
    cta_url: 'https://example.com',
    cta_type: 'url',
    disclosure_label: 'Sponsored',
    status: 'approved',
    weight: 1,
    post: { id: 10, type: partial.postType ?? null },
    campaign: {
      id: 1,
      name: 'Campaign',
      surfaces: partial.surfaces ?? ['live_overlay', 'live_break'],
    },
  };
}

describe('live-ad-take-mode', () => {
  it('maps image/banner creatives to overlay', () => {
    expect(preferredModeForCreative(creative({ postType: 'image' }))).toBe('overlay');
    expect(creativeMediaLabel(creative({ postType: 'image' }))).toBe('Image');
  });

  it('maps video creatives to break', () => {
    expect(preferredModeForCreative(creative({ postType: 'video' }))).toBe('break');
    expect(creativeMediaLabel(creative({ postType: 'video' }))).toBe('Video');
  });

  it('falls back when preferred surface is missing', () => {
    expect(preferredModeForCreative(creative({ postType: 'video', surfaces: ['live_overlay'] }))).toBe('overlay');
    expect(preferredModeForCreative(creative({ postType: 'image', surfaces: ['live_break'] }))).toBe('break');
  });

  it('returns null without live surfaces', () => {
    expect(preferredModeForCreative(creative({ surfaces: [] }))).toBeNull();
    expect(liveTakeCreativeOptions([creative({ surfaces: [] })])).toEqual([]);
  });
});
