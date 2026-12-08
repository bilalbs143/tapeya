import { describe, expect, it } from 'vitest';

import { claimNextMidrollCue, defaultVodMidrollCuesSec, parseVodAdBundle } from './vodAd';

describe('defaultVodMidrollCuesSec', () => {
  it('returns empty for short or invalid duration', () => {
    expect(defaultVodMidrollCuesSec(479)).toEqual([]);
    expect(defaultVodMidrollCuesSec(Number.NaN)).toEqual([]);
  });

  it('schedules every 480s with tail buffer and max 3', () => {
    expect(defaultVodMidrollCuesSec(600)).toEqual([480]);
    expect(defaultVodMidrollCuesSec(1000)).toEqual([480]);
    expect(defaultVodMidrollCuesSec(2000)).toEqual([480, 960, 1440]);
  });

  it('honors Ads settings policy from the embed', () => {
    const policy = { intervalSec: 300, minDurationSec: 300, tailBufferSec: 30, maxCues: 2 };
    expect(defaultVodMidrollCuesSec(299, policy)).toEqual([]);
    expect(defaultVodMidrollCuesSec(400, policy)).toEqual([300]);
    expect(defaultVodMidrollCuesSec(900, policy)).toEqual([300, 600]);
  });
});

describe('claimNextMidrollCue', () => {
  it('marks all elapsed cues fired and returns one', () => {
    const fired = new Set<number>();
    expect(claimNextMidrollCue([480, 960, 1440], fired, 1800)).toBe(480);
    expect([...fired]).toEqual([480, 960, 1440]);
    expect(claimNextMidrollCue([480, 960, 1440], fired, 1900)).toBeNull();
  });
});

describe('parseVodAdBundle', () => {
  it('parses midroll slot and cues', () => {
    const bundle = parseVodAdBundle({
      preroll: null,
      overlay: null,
      midroll: {
        surface: 'highlight_midroll',
        sponsorship: {
          is_sponsored: true,
          creative_id: 9,
          campaign_id: 3,
          brand: { name: 'Acme', logo_url: null },
          title: 'Acme',
          cta: { label: 'Learn more', url: 'https://example.com', type: 'url' },
        },
        creative: { id: 9, type: 'image', body: 'Ad', cover_url: null, media: [] },
      },
      midroll_cues_sec: [120, 480],
      midroll_cues_auto: false,
    });

    expect(bundle?.midroll?.surface).toBe('highlight_midroll');
    expect(bundle?.midrollCuesSec).toEqual([120, 480]);
    expect(bundle?.midrollCuesAuto).toBe(false);
    expect(bundle?.midrollPolicy).toBeNull();
  });

  it('parses midroll_policy when cues are auto', () => {
    const bundle = parseVodAdBundle({
      preroll: null,
      overlay: null,
      midroll: {
        surface: 'highlight_midroll',
        sponsorship: {
          is_sponsored: true,
          creative_id: 9,
          campaign_id: 3,
          brand: { name: 'Acme', logo_url: null },
          title: 'Acme',
          cta: { label: 'Learn more', url: 'https://example.com', type: 'url' },
        },
        creative: { id: 9, type: 'image', body: 'Ad', cover_url: null, media: [] },
      },
      midroll_cues_sec: [],
      midroll_cues_auto: true,
      midroll_policy: {
        interval_sec: 300,
        min_duration_sec: 300,
        tail_buffer_sec: 30,
        max_cues: 2,
        min_first_cue_sec: 60,
        min_gap_sec: 120,
      },
    });

    expect(bundle?.midrollCuesAuto).toBe(true);
    expect(bundle?.midrollPolicy).toEqual({
      intervalSec: 300,
      minDurationSec: 300,
      tailBufferSec: 30,
      maxCues: 2,
    });
  });
});
