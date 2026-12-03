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
};

describe('tournamentEditDiff', () => {
  it('is empty when nothing changed (whitespace ignored)', () => {
    expect(tournamentEditDiff(base, { ...base, name: ' Cup ' })).toEqual({});
  });

  it('only sends changed fields and clears prize to null', () => {
    const diff = tournamentEditDiff({ ...base, prize: 'Trophy' }, { ...base, prize: '', numberOfTeams: 6 });
    expect(diff).toEqual({ prize: null, numberOfTeams: 6 });
    expect(updateToWireBody(diff)).toEqual({ prize: null, number_of_teams: 6 });
  });
});
