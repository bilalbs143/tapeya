import { describe, expect, it } from 'vitest';

import { parseMatchFeed } from './matchSchemas';

const item = (id: number, status: string, tournament: { id: number; name: string } | null) => ({
  id,
  status,
  match_date: '2026-12-05',
  match_time: '10:00:00',
  tournament_id: 21,
  tournament,
  home_team: { id: 1, name: 'Kings' },
  away_team: { id: 2, name: 'Hawks' },
});

describe('parseMatchFeed', () => {
  it('keeps server order, tags tournament names, and exposes the next page', () => {
    const feed = parseMatchFeed({
      success: true,
      data: {
        items: [item(5, 'in_progress', { id: 21, name: 'Islamabad Cup' }), item(4, 'scheduled', null)],
        tournaments: [{ id: 21, name: 'Islamabad Cup' }],
        next_page: 2,
      },
    });

    expect(feed.matches.map((m) => [m.id, m.tournamentName])).toEqual([
      [5, 'Islamabad Cup'],
      [4, 'Islamabad Cup'],
    ]);
    expect(feed.tournaments).toEqual([{ id: 21, name: 'Islamabad Cup' }]);
    expect(feed.nextPage).toBe(2);
  });
});
