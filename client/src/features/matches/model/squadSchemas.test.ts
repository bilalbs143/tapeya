import { describe, expect, it } from 'vitest';

import { parseTeamSquad, parseTournamentTeamSquad } from './squadSchemas';

const player = { id: 7, name: ' Ali Khan ', nickname: 'ali', playing_role: 'batter', batting_style: null };

describe('squadSchemas', () => {
  it('parses the club roster list', () => {
    expect(parseTeamSquad({ data: [player] })).toEqual([{ id: 7, name: 'Ali Khan', role: 'batter', hand: null }]);
  });

  it('parses a tournament squad envelope', () => {
    const raw = { data: { team_id: 3, own_squad: true, players: [{ ...player, name: null }] } };
    expect(parseTournamentTeamSquad(raw)).toEqual([{ id: 7, name: 'ali', role: 'batter', hand: null }]);
  });
});
