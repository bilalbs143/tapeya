import { describe, expect, it } from 'vitest';

import { spotlightCardWidth } from './awardDisplay';

describe('spotlightCardWidth', () => {
  it('fits a 3:4 card to the height on a short box', () => {
    // (316 - 16) * 3/4 = 225, narrower than 64% of 375 (240).
    expect(spotlightCardWidth(375, 316)).toBe(225);
  });

  it('caps at 64% of the width so neighbours peek in, and at 320px on tablets', () => {
    expect(spotlightCardWidth(440, 800)).toBe(281);
    expect(spotlightCardWidth(768, 900)).toBe(320);
  });

  it('returns null before the box has a size', () => {
    expect(spotlightCardWidth(0, 0)).toBeNull();
    expect(spotlightCardWidth(375, 10)).toBeNull();
  });
});
