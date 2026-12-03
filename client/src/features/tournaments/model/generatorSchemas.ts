import { z } from 'zod';

import { unwrapData } from '@/shared/api/unwrap';

const plannedFixtureWireSchema = z.object({
  home_team_id: z.number(),
  away_team_id: z.number(),
  home_name: z.string(),
  away_name: z.string(),
  group_index: z.number().nullable(),
  match_date: z.string(),
  match_time: z.string(),
});

const generatedWireSchema = z.object({
  fixtures: z.array(plannedFixtureWireSchema),
  created: z.number(),
  /** Group stage only — teams with no group, left out of the plan. */
  skipped_teams: z.array(z.object({ id: z.number(), name: z.string() })).default([]),
});

export type PlannedFixture = {
  key: string;
  title: string;
  groupIndex: number | null;
  matchDate: string;
  matchTime: string;
};

export type GeneratedFixturesResult = {
  fixtures: PlannedFixture[];
  created: number;
  /** Names of teams left out because they have no group yet. */
  skippedTeams: string[];
};

export function parseGeneratedFixtures(raw: unknown): GeneratedFixturesResult {
  const data = unwrapData(generatedWireSchema)(raw);
  return {
    created: data.created,
    skippedTeams: data.skipped_teams.map((t) => t.name),
    fixtures: data.fixtures.map((f) => ({
      key: `${f.home_team_id}-${f.away_team_id}`,
      title: `${f.home_name} vs ${f.away_name}`,
      groupIndex: f.group_index,
      matchDate: f.match_date,
      matchTime: f.match_time,
    })),
  };
}

/** First day the generator should use: tournament start, or today if that has passed. */
export function generatorStartDate(tournamentStart: string | null, todayIso: string): string {
  if (!tournamentStart || tournamentStart < todayIso) return todayIso;
  return tournamentStart;
}
