import { describe, expect, it } from 'vitest';

import {
  clampSuperOverBalls,
  inningsLabel,
  isChaseInnings,
  splitSuperOverResult,
  superOverBallsLabel,
  superOverEligible,
  superOverRounds,
} from './superOver';

describe('superOver', () => {
  it('labels ball counts the way scorers say them', () => {
    expect(superOverBallsLabel(6)).toBe('1 over');
    expect(superOverBallsLabel(3)).toBe('½ over (3 balls)');
    expect(superOverBallsLabel(12)).toBe('2 overs');
    expect(superOverBallsLabel(8)).toBe('8 balls');
    expect(superOverBallsLabel(1)).toBe('1 ball');
  });

  it('keeps custom balls within 1–12', () => {
    expect(clampSuperOverBalls(0)).toBe(1);
    expect(clampSuperOverBalls(20)).toBe(12);
    expect(clampSuperOverBalls(7)).toBe(7);
  });

  it('never calls a Super Over a fresh first innings', () => {
    expect(inningsLabel(1, null)).toBe('1st Innings');
    expect(inningsLabel(2, null)).toBe('2nd Innings');
    expect(inningsLabel(3, 1)).toBe('Super Over');
    expect(inningsLabel(6, 2)).toBe('Super Over 2');
  });

  it('treats every even innings as a chase', () => {
    expect(isChaseInnings(1)).toBe(false);
    expect(isChaseInnings(2)).toBe(true);
    expect(isChaseInnings(3)).toBe(false);
    expect(isChaseInnings(4)).toBe(true);
  });

  it('filters pickers to the current XI, minus bans and the last over bowler', () => {
    const players = [1, 2, 3, 4].map((id) => ({ id, name: `P${id}` }));

    expect(superOverEligible(players, { xiIds: [1, 2, 3], bannedIds: [2] }, 3).map((p) => p.id)).toEqual([1]);
    expect(superOverEligible(players, { xiIds: [], bannedIds: [] }).map((p) => p.id)).toEqual([1, 2, 3, 4]);
  });
});

describe('superOverRounds', () => {
  const row = (side: 'home' | 'away', short: string, runs: number, round: number | null) => ({
    side,
    short,
    runs,
    wickets: 1,
    superOverRound: round,
  });

  it('groups by round in batting order and names each outcome', () => {
    const rounds = superOverRounds([
      row('home', 'LAH', 150, null),
      row('away', 'KAR', 9, 2),
      row('home', 'LAH', 8, 1),
      row('away', 'KAR', 8, 1),
      row('home', 'LAH', 3, 2),
      row('away', 'KAR', 4, 3),
    ]);
    expect(rounds.map((r) => [r.label, r.outcome, r.winnerSide])).toEqual([
      ['Super Over', 'tied', null],
      ['Super Over 2', 'won', 'away'],
      ['Super Over 3', 'open', null],
    ]);
    expect(rounds[1]?.sides.map((s) => s.short)).toEqual(['KAR', 'LAH']);
  });
});

describe('splitSuperOverResult', () => {
  it('splits the Super Over result into eyebrow + headline', () => {
    expect(splitSuperOverResult('Match tied (QA Falcons won the Super Over)')).toEqual({
      eyebrow: 'Match Tied',
      headline: 'QA Falcons won the Super Over',
    });
    expect(splitSuperOverResult('Lahore won by 4 runs')).toBeNull();
    expect(splitSuperOverResult(null)).toBeNull();
  });
});
