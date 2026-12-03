import { z } from 'zod';

import { unwrapData, unwrapList } from '@/shared/api/unwrap';

const teamBriefWireSchema = z.object({
  id: z.number(),
  name: z.string(),
  logo: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
});

/** Wire — `TournamentMatchResource` (fixtures list). */

export const tournamentMatchWireSchema = z.object({
  id: z.number(),
  match_date: z.string().nullable().optional(),
  match_time: z.string().nullable().optional(),
  venue_name: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  status_label: z.string().nullable().optional(),
  group_index: z.number().nullable().optional(),
  home_team: teamBriefWireSchema.nullable().optional(),
  away_team: teamBriefWireSchema.nullable().optional(),
  home_team_id: z.number().nullable().optional(),
  away_team_id: z.number().nullable().optional(),
  overs: z.number().nullable().optional(),
  players_per_side: z.number().nullable().optional(),
  is_knockout: z.boolean().optional(),
});
export type TournamentMatchWire = z.infer<typeof tournamentMatchWireSchema>;

export type FixtureStatus = 'upcoming' | 'live' | 'result';

export type TournamentFixture = {
  id: number;
  /** Raw `MatchStatusEnum` value — `scheduled` fixtures are still editable. */
  apiStatus: string;
  homeTeamId: number | null;
  awayTeamId: number | null;
  overs: number | null;
  playersPerSide: number | null;
  /** Knockout / playoff: a tie must go to a Super Over. */
  isKnockout: boolean;
  matchDate: string | null;
  matchTime: string | null;
  venueName: string | null;
  status: FixtureStatus;
  statusLabel: string;
  groupIndex: number | null;
  homeName: string;
  awayName: string;
  title: string;
  meta: string;
};

function toFixtureStatus(raw: string | null | undefined): FixtureStatus {
  const s = (raw ?? '').toLowerCase();
  if (s === 'live' || s === 'in_progress' || s === 'innings_break') return 'live';
  if (s === 'completed' || s === 'result' || s === 'abandoned' || s === 'cancelled' || s === 'no_result') {
    return 'result';
  }
  return 'upcoming';
}

export function matchToFixture(wire: TournamentMatchWire): TournamentFixture {
  const homeName = wire.home_team?.name?.trim() || 'Home';
  const awayName = wire.away_team?.name?.trim() || 'Away';
  const status = toFixtureStatus(wire.status);
  const datePart = wire.match_date
    ? new Date(`${wire.match_date}T12:00:00`).toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : '';
  const timePart = wire.match_time ? String(wire.match_time).slice(0, 5) : '';
  const venue = wire.venue_name?.trim() || '';
  const meta = [datePart, timePart, venue].filter(Boolean).join(' · ');

  return {
    id: wire.id,
    apiStatus: (wire.status ?? 'scheduled').toLowerCase(),
    homeTeamId: wire.home_team_id ?? wire.home_team?.id ?? null,
    awayTeamId: wire.away_team_id ?? wire.away_team?.id ?? null,
    overs: wire.overs ?? null,
    playersPerSide: wire.players_per_side ?? null,
    isKnockout: wire.is_knockout ?? false,
    matchDate: wire.match_date ?? null,
    matchTime: wire.match_time ?? null,
    venueName: wire.venue_name ?? null,
    status,
    statusLabel: wire.status_label?.trim() || status,
    groupIndex: wire.group_index ?? null,
    homeName,
    awayName,
    title: `${homeName} vs ${awayName}`,
    meta: meta || 'Schedule TBA',
  };
}

export function parseTournamentMatches(raw: unknown): TournamentFixture[] {
  return unwrapList(tournamentMatchWireSchema)(raw).map(matchToFixture);
}

export type ScorecardHubMatch = TournamentFixture & {
  tournamentId: number;
  tournamentName: string;
};

export type ScorecardHubTournament = {
  id: number;
  name: string;
};

export type ScorecardHub = {
  tournaments: ScorecardHubTournament[];
  matches: ScorecardHubMatch[];
};

const matchFeedWireSchema = z.object({
  items: z.array(
    tournamentMatchWireSchema.extend({
      tournament_id: z.number(),
      tournament: z.object({ id: z.number(), name: z.string() }).passthrough().nullable().optional(),
    })
  ),
  tournaments: z.array(z.object({ id: z.number(), name: z.string() })),
  next_page: z.number().nullable(),
});

export type MatchFeedPage = ScorecardHub & { nextPage: number | null };

/** GET /matches/feed — open-tournament fixtures, server-sorted (live → upcoming → results). */
export function parseMatchFeed(raw: unknown): MatchFeedPage {
  const wire = unwrapData(matchFeedWireSchema)(raw);
  const names = new Map(wire.tournaments.map((t) => [t.id, t.name]));
  return {
    tournaments: wire.tournaments,
    matches: wire.items.map((item) => ({
      ...matchToFixture(item),
      tournamentId: item.tournament_id,
      tournamentName: item.tournament?.name ?? names.get(item.tournament_id) ?? '',
    })),
    nextPage: wire.next_page,
  };
}

export type TournamentReactionCounts = {
  likesCount: number;
  dislikesCount: number;
  sharesCount: number;
  myReaction: 'like' | 'dislike' | null;
};

export const reactionCountsWireSchema = z.object({
  likes_count: z.number(),
  dislikes_count: z.number(),
  shares_count: z.number(),
  my_reaction: z.enum(['like', 'dislike']).nullable().optional(),
});

export function parseReactionCounts(raw: unknown): TournamentReactionCounts {
  const body = typeof raw === 'object' && raw != null && 'data' in raw ? (raw as { data: unknown }).data : raw;
  const wire = reactionCountsWireSchema.parse(body);
  return {
    likesCount: wire.likes_count,
    dislikesCount: wire.dislikes_count,
    sharesCount: wire.shares_count,
    myReaction: wire.my_reaction ?? null,
  };
}
