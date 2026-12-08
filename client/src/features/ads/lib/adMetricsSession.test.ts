import { beforeEach, describe, expect, it } from 'vitest';

import { hasTrackedAdMetric, markAdMetric, resetAdMetricsSessionForTests } from './adMetricsSession';

describe('adMetricsSession', () => {
  beforeEach(() => {
    resetAdMetricsSessionForTests();
  });

  it('tracks each kind once per surface/creative', () => {
    expect(hasTrackedAdMetric('home_feed', 9, 'impression')).toBe(false);
    markAdMetric('home_feed', 9, 'impression');
    expect(hasTrackedAdMetric('home_feed', 9, 'impression')).toBe(true);
    expect(hasTrackedAdMetric('home_feed', 9, 'view')).toBe(false);
    expect(hasTrackedAdMetric('reels_feed', 9, 'impression')).toBe(false);
  });

  it('scopes live metrics per take id', () => {
    markAdMetric('live_overlay', 9, 'impression', 501);
    expect(hasTrackedAdMetric('live_overlay', 9, 'impression', 501)).toBe(true);
    expect(hasTrackedAdMetric('live_overlay', 9, 'impression', 502)).toBe(false);
    expect(hasTrackedAdMetric('live_break', 9, 'impression', 501)).toBe(false);
  });

  it('scopes live metrics per take occurrence so re-shows count', () => {
    markAdMetric('live_overlay', 9, 'impression', 501, 0);
    expect(hasTrackedAdMetric('live_overlay', 9, 'impression', 501, 0)).toBe(true);
    expect(hasTrackedAdMetric('live_overlay', 9, 'impression', 501, 1)).toBe(false);
    markAdMetric('live_overlay', 9, 'impression', 501, 1);
    expect(hasTrackedAdMetric('live_overlay', 9, 'impression', 501, 1)).toBe(true);
  });

  it('scopes vod break metrics per occurrence so mid-roll cues count', () => {
    markAdMetric('highlight_midroll', 9, 'impression', undefined, 480);
    expect(hasTrackedAdMetric('highlight_midroll', 9, 'impression', undefined, 480)).toBe(true);
    expect(hasTrackedAdMetric('highlight_midroll', 9, 'impression', undefined, 960)).toBe(false);
    markAdMetric('highlight_preroll', 9, 'impression', undefined, 1);
    expect(hasTrackedAdMetric('highlight_preroll', 9, 'impression', undefined, 2)).toBe(false);
  });
});
