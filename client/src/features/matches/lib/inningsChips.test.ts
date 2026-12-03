import { describe, expect, it } from 'vitest';

import type { ScorecardInningsWire } from '../model/scorecardSchemas';
import { defaultInningsIndex, inningsChipLabel, type InningsChipSource, inningsSide } from './inningsChips';

const inn = (over: Partial<InningsChipSource>): InningsChipSource => ({
  inningsNumber: 1,
  superOverRound: null,
  status: 'completed',
  sideShort: 'SLT',
  sideName: 'Multan Sultans',
  ...over,
});

describe('inningsChipLabel', () => {
  it('labels main innings and Super Over rounds', () => {
    expect(inningsChipLabel(inn({}))).toBe('SLT · 1st');
    expect(inningsChipLabel(inn({ inningsNumber: 2, sideShort: 'ZLM' }))).toBe('ZLM · 2nd');
    expect(inningsChipLabel(inn({ inningsNumber: 3, superOverRound: 1 }))).toBe('SLT · SO');
    expect(inningsChipLabel(inn({ inningsNumber: 5, superOverRound: 2 }))).toBe('SLT · SO 2');
  });

  it('falls back to the team name, then the innings number', () => {
    expect(inningsChipLabel(inn({ sideShort: null, sideName: 'Zalmi' }))).toBe('Zalmi · 1st');
    expect(inningsChipLabel(inn({ sideShort: null, sideName: null }))).toBe('Innings 1 · 1st');
  });
});

describe('defaultInningsIndex', () => {
  it('opens on the innings being played, not a later one that has not started', () => {
    expect(
      defaultInningsIndex([inn({ status: 'in_progress' }), inn({ inningsNumber: 2, status: 'not_started' })])
    ).toBe(0);
  });

  it('opens on the latest finished innings when none is in play', () => {
    expect(defaultInningsIndex([inn({}), inn({ inningsNumber: 2 })])).toBe(1);
    expect(defaultInningsIndex([inn({ status: 'not_started' })])).toBe(0);
    expect(defaultInningsIndex([])).toBe(0);
  });
});

describe('inningsSide', () => {
  it("uses the fixture's short code for the batting side", () => {
    const wire = { batting_team_id: 7, batting_team: { name: 'Peshawar Zalmi' } } as ScorecardInningsWire;
    expect(inningsSide(wire, { homeTeamId: 6, awayTeamId: 7, homeShort: 'SLT', awayShort: 'ZLM' })).toEqual({
      battingSide: 'away',
      sideShort: 'ZLM',
    });
    expect(inningsSide(wire).sideShort).toBe('P. Zalmi');
  });
});
