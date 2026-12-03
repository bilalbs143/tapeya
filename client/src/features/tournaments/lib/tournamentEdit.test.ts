import { describe, expect, it } from 'vitest';

import { updateToWireBody } from '../model/schemas';
import { tournamentEditDiff, type TournamentEditDraft } from './tournamentEdit';

const base: TournamentEditDraft = {
  name: 'Cup',
  shortName: 'CUP',
  venueName: 'Ground',
  startDate: '2026-12-01',
  endDate: '2026-12-10',
  prize: '',
  numberOfTeams: 4,
  groupCount: 2,
  defaultOvers: 20,
  defaultPlayersPerSide: 11,
};

describe('tournamentEditDiff', () => {
  it('is empty when nothing changed (whitespace ignored)', () => {
    expect(tournamentEditDiff(base, { ...base, name: ' Cup ' })).toEqual({});
  });

  it('only sends changed fields and clears prize to null', () => {
    const diff = tournamentEditDiff({ ...base, prize: 'Trophy' }, { ...base, prize: '', defaultOvers: 8 });
    expect(diff).toEqual({ prize: null, defaultOvers: 8 });
    expect(updateToWireBody(diff)).toEqual({ prize: null, default_overs: 8 });
  });
});
