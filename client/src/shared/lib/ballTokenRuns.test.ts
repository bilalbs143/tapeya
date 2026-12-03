import { describe, expect, it } from 'vitest';

import { ballTokenRuns, ballTokensRuns } from './ballTokenRuns';

describe('ballTokenRuns', () => {
  it('adds the 1-run penalty to wides and no-balls', () => {
    expect(ballTokenRuns('WD')).toBe(1);
    expect(ballTokenRuns('2WD')).toBe(3);
    expect(ballTokenRuns('NB')).toBe(1);
    expect(ballTokenRuns('4NB')).toBe(5);
  });

  it('counts other tokens as shown', () => {
    expect(ballTokenRuns('4')).toBe(4);
    expect(ballTokenRuns('0')).toBe(0);
    expect(ballTokenRuns('W')).toBe(0);
    expect(ballTokenRuns('1+W')).toBe(1);
    expect(ballTokenRuns('2LB')).toBe(2);
    expect(ballTokenRuns(6)).toBe(6);
  });

  it('sums an over', () => {
    expect(ballTokensRuns(['4', '1', '0', 'WD', '6'])).toBe(12);
  });
});
