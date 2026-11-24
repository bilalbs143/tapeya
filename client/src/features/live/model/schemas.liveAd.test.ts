import { describe, expect, it } from 'vitest';

import { mergeLiveStreamPatch, toLiveStream } from './schemas';

const baseWire = {
  id: 101,
  match_id: null,
  tournament_id: null,
  is_self_serve: true,
  orientation: 'portrait',
  title: 'Sunday Cup',
  description: '',
  thumbnail_url: null,
  ads_allowed: true,
  stream: {
    status: 'live' as const,
    provider: 'external',
    embed_id: null,
    playback: null,
    started_at: null,
    ended_at: null,
  },
};

const overlayTake = {
  id: 501,
  mode: 'overlay' as const,
  status: 'live',
  sponsorship: {
    is_sponsored: true,
    campaign_id: 12,
    creative_id: 34,
    disclosure_label: 'Sponsored',
    title: 'Kit',
    cta: null,
    brand: { name: 'Brand', logo_url: null, partner_id: null },
  },
  creative: null,
};

describe('toLiveStream active_take', () => {
  it('keeps active_take when the show payload includes it', () => {
    const stream = toLiveStream({ ...baseWire, active_take: overlayTake });
    expect(stream.activeTakeKnown).toBe(true);
    expect(stream.activeTake?.id).toBe(501);
    expect(stream.adsAllowed).toBe(true);
  });

  it('marks take unknown when the hub/status payload omits active_take', () => {
    const hubWire = {
      id: baseWire.id,
      match_id: baseWire.match_id,
      tournament_id: baseWire.tournament_id,
      is_self_serve: baseWire.is_self_serve,
      orientation: baseWire.orientation,
      title: baseWire.title,
      description: baseWire.description,
      thumbnail_url: baseWire.thumbnail_url,
      stream: baseWire.stream,
    };
    const stream = toLiveStream(hubWire);
    expect(stream.activeTakeKnown).toBe(false);
    expect(stream.activeTake).toBeNull();
    expect(stream.adsAllowedKnown).toBe(false);
  });
});

describe('mergeLiveStreamPatch', () => {
  it('preserves an on-air take across status patches that omit active_take', () => {
    const withTake = toLiveStream({ ...baseWire, active_take: overlayTake });
    const statusOnly = toLiveStream({
      id: baseWire.id,
      match_id: baseWire.match_id,
      tournament_id: baseWire.tournament_id,
      is_self_serve: baseWire.is_self_serve,
      orientation: baseWire.orientation,
      title: baseWire.title,
      description: baseWire.description,
      thumbnail_url: baseWire.thumbnail_url,
      stream: { ...baseWire.stream, status: 'live' },
    });
    const merged = mergeLiveStreamPatch(withTake, statusOnly);
    expect(merged.activeTake?.id).toBe(501);
    expect(merged.activeTakeKnown).toBe(true);
    expect(merged.adsAllowed).toBe(true);
  });

  it('allows an explicit null take to clear the cache', () => {
    const withTake = toLiveStream({ ...baseWire, active_take: overlayTake });
    const cleared = toLiveStream({ ...baseWire, active_take: null });
    expect(mergeLiveStreamPatch(withTake, cleared).activeTake).toBeNull();
  });

  it('applies ads_allowed when the patch includes it', () => {
    const withAds = toLiveStream({ ...baseWire, ads_allowed: true, active_take: overlayTake });
    const disabled = toLiveStream({ ...baseWire, ads_allowed: false });
    expect(mergeLiveStreamPatch(withAds, disabled).adsAllowed).toBe(false);
  });
});
