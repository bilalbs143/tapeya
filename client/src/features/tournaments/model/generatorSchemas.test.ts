import { describe, expect, it } from 'vitest';

import { generatorStartDate, parseGeneratedFixtures } from './generatorSchemas';

describe('generator schemas', () => {
  it('parses the plan into rows', () => {
    const result = parseGeneratedFixtures({
      data: {
        created: 0,
        fixtures: [
          {
            home_team_id: 1,
            away_team_id: 2,
            home_name: 'Lions',
            away_name: 'Tigers',
            group_index: null,
            match_date: '2026-12-10',
            match_time: '10:00',
          },
        ],
      },
    });
    expect(result.fixtures[0]).toEqual({
      key: '1-2',
      title: 'Lions vs Tigers',
      groupIndex: null,
      matchDate: '2026-12-10',
      matchTime: '10:00',
    });
    expect(result.skippedTeams).toEqual([]);
  });

  it('names teams left out for having no group', () => {
    const result = parseGeneratedFixtures({
      data: { created: 0, fixtures: [], skipped_teams: [{ id: 9, name: 'Falcons' }] },
    });
    expect(result.skippedTeams).toEqual(['Falcons']);
  });

  it('never starts in the past', () => {
    expect(generatorStartDate('2026-12-01', '2026-12-03')).toBe('2026-12-03');
    expect(generatorStartDate('2026-12-10', '2026-12-03')).toBe('2026-12-10');
    expect(generatorStartDate(null, '2026-12-03')).toBe('2026-12-03');
  });
});
