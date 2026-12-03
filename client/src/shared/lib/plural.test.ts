import { describe, expect, it } from 'vitest';

import { plural } from './plural';

describe('plural', () => {
  it('uses the singular only for exactly one', () => {
    expect(plural(1, 'over')).toBe('1 over');
    expect(plural(0, 'over')).toBe('0 overs');
    expect(plural(20, 'over')).toBe('20 overs');
    expect(plural(2, 'match', 'matches')).toBe('2 matches');
  });
});
