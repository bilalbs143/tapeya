import { describe, expect, it } from 'vitest';

import { deriveChaseView, deriveOverView } from './scoringDeskDerived';

describe('deriveOverView', () => {
  it('counts legal balls and sums last-six runs from tokens', () => {
    const view = deriveOverView({
      deliveries: [{ token: '1' }, { token: 'wd' }, { token: '4' }, { token: 'nb+1' }],
      overNumber: 2,
      ballsInOver: 2,
      freeHit: true,
    });
    expect(view.overNum).toBe(3);
    expect(view.overBalls).toEqual(['1', 'wd', '4', 'nb+1']);
    expect(view.legalBallsInOver).toBe(2);
    expect(view.freeHitBall).toBe(3);
    expect(view.overRuns).toBe(8); // wides and no-balls carry a 1-run penalty
  });

  it('starts at over 1 and clears overRuns when empty', () => {
    const view = deriveOverView({ deliveries: [], overNumber: 0, ballsInOver: 0, freeHit: false });
    expect(view.overNum).toBe(1);
    expect(view.freeHitBall).toBeNull();
    expect(view.overRuns).toBeNull();
  });
});

describe('deriveChaseView', () => {
  it('returns chase only in 2nd+ innings with target', () => {
    expect(deriveChaseView({ inningsNumber: 1, runsToWin: 40, target: 120, ballsRemaining: 30 })).toBeNull();
    expect(deriveChaseView({ inningsNumber: 2, runsToWin: 40, target: 120, ballsRemaining: 30 })).toEqual({
      need: 40,
      ballsLeft: 30,
      target: 120,
    });
  });

  it('has nothing to chase while scores are level and a decision is pending', () => {
    expect(
      deriveChaseView({ inningsNumber: 2, runsToWin: 1, target: 7, ballsRemaining: 0, tiePending: true })
    ).toBeNull();
  });

  it('treats a Super Over chase (innings 4) as a chase', () => {
    expect(deriveChaseView({ inningsNumber: 4, runsToWin: 7, target: 7, ballsRemaining: 6 })?.need).toBe(7);
  });
});
