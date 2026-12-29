import { baseApi } from '@/shared/api/baseApi';
import { LIST_KEEP_S } from '@/shared/api/listCache';
import type { MutationResult, Paginated } from '@/shared/api/types';
import { unwrapData, unwrapList, unwrapMessage, unwrapMutation, unwrapPaginated } from '@/shared/api/unwrap';
import type { RootState } from '@/shared/store/store';

import { type GeneratedFixturesResult, parseGeneratedFixtures } from '../model/generatorSchemas';
import {
  type MatchFeedPage,
  parseMatchFeed,
  parseReactionCounts,
  parseTournamentMatches,
  type TournamentFixture,
  type TournamentReactionCounts,
} from '../model/matchSchemas';
import {
  type CreateTournamentInput,
  toDomain,
  type Tournament,
  type TournamentWire,
  tournamentWireSchema,
  toWireBody,
  type UpdateTournamentInput,
  updateToWireBody,
} from '../model/schemas';
import { parseTournamentSeasonStats, type TournamentSeasonStats } from '../model/seasonStatsSchemas';
import { parseSquadOccupancy, type SquadOccupancy } from '../model/squadSchemas';
import { parseTournamentStandings, type TournamentStandings } from '../model/standingsSchemas';
import {
  type CreateTeamInput,
  createTeamToWire,
  teamToDomain,
  type TournamentTeam,
  tournamentTeamWireSchema,
} from '../model/teamSchemas';

/** PATCH /matches/:id body — any subset; `match_time` is `HH:mm`. */
export type FixtureUpdateBody = {
  match_date?: string;
  match_time?: string;
  venue_name?: string;
  overs?: number;
  players_per_side?: number;
  is_knockout?: boolean;
};

function mapTournamentPage(raw: unknown): Paginated<Tournament> {
  const page = unwrapPaginated(tournamentWireSchema)(raw);
  return { items: page.items.map(toDomain), meta: page.meta };
}

function mapTournament(raw: unknown): Tournament {
  return toDomain(unwrapData(tournamentWireSchema)(raw));
}

function mapTournamentMutation(raw: unknown): MutationResult<Tournament> {
  const result = unwrapMutation(tournamentWireSchema)(raw);
  return {
    message: result.message,
    created: result.created,
    data: result.data ? toDomain(result.data) : null,
  };
}

function mapTournamentTeams(raw: unknown): TournamentTeam[] {
  return unwrapList(tournamentTeamWireSchema)(raw).map(teamToDomain);
}

function mapTeamMutation(raw: unknown): MutationResult<TournamentTeam> {
  const result = unwrapMutation(tournamentTeamWireSchema)(raw);
  return {
    message: result.message,
    created: result.created,
    data: result.data ? teamToDomain(result.data) : null,
  };
}

export const tournamentsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Organizer list — GET /tournaments?organizer_tournaments=1 */
    getTournaments: builder.query<Paginated<Tournament>, { page?: number; all?: boolean } | undefined>({
      query: (params) => ({
        url: '/tournaments',
        params: {
          organizer_tournaments: 1,
          ...(params && 'all' in params && params.all ? { all: 1 } : {}),
          ...(params && 'page' in params && params.page != null ? { page: params.page } : {}),
        },
      }),
      transformResponse: mapTournamentPage,
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((t) => ({ type: 'Tournament' as const, id: t.id })),
              { type: 'Tournament', id: 'LIST' },
            ]
          : [{ type: 'Tournament', id: 'LIST' }],
    }),

    getTournament: builder.query<Tournament, number>({
      query: (id) => `/tournaments/${id}`,
      transformResponse: mapTournament,
      providesTags: (_result, _error, id) => [{ type: 'Tournament', id }],
    }),

    /** Fan discover — GET /tournaments?all=1; client filters upcoming by end_date. */
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- RTK Query no-arg query
    getDiscoverTournaments: builder.query<Paginated<Tournament>, void>({
      query: () => ({
        url: '/tournaments',
        params: { all: 1 },
      }),
      transformResponse: mapTournamentPage,
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((t) => ({ type: 'Tournament' as const, id: t.id })),
              { type: 'Tournament', id: 'DISCOVER' },
            ]
          : [{ type: 'Tournament', id: 'DISCOVER' }],
    }),

    /** Scorecard hub — GET /tournaments?all=1&with_matches=1. */

    /**
     * Public scorecard feed — GET /matches/feed. Pages merge into one list per tournament filter;
     * page 1 replaces it (filter change / refetch).
     */
    getMatchFeed: builder.query<MatchFeedPage, { tournamentId: number | null; page: number }>({
      query: ({ tournamentId, page }) => ({
        url: '/matches/feed',
        params: { page, ...(tournamentId != null ? { tournament_id: tournamentId } : {}) },
      }),
      transformResponse: (raw: unknown) => parseMatchFeed(raw),
      keepUnusedDataFor: LIST_KEEP_S,
      serializeQueryArgs: ({ queryArgs }) => `matchFeed-${queryArgs.tournamentId ?? 'all'}`,
      merge: (cache, incoming, { arg }) => {
        if (arg.page === 1) return incoming;
        const seen = new Set(cache.matches.map((m) => m.id));
        cache.matches.push(...incoming.matches.filter((m) => !seen.has(m.id)));
        cache.tournaments = incoming.tournaments;
        cache.nextPage = incoming.nextPage;
        return cache;
      },
      forceRefetch: ({ currentArg, previousArg }) =>
        currentArg?.page !== previousArg?.page || currentArg?.tournamentId !== previousArg?.tournamentId,
      providesTags: [{ type: 'Tournament', id: 'SCORECARD_HUB' }],
    }),

    /** Fixtures — GET /tournaments/:id/matches?all=1 */
    getTournamentMatches: builder.query<TournamentFixture[], number>({
      query: (tournamentId) => ({
        url: `/tournaments/${tournamentId}/matches`,
        params: { all: 1 },
      }),
      transformResponse: (raw: unknown) => parseTournamentMatches(raw),
      providesTags: (_r, _e, tournamentId) => [
        { type: 'Match', id: `TOURNAMENT_${tournamentId}` },
        { type: 'Tournament', id: tournamentId },
      ],
    }),

    /** Round-robin generator — POST /tournaments/:id/fixtures/generate (`dryRun` previews only). */
    generateFixtures: builder.mutation<
      GeneratedFixturesResult,
      { tournamentId: number; startDate: string; times: string[]; dryRun: boolean }
    >({
      query: ({ tournamentId, startDate, times, dryRun }) => ({
        url: `/tournaments/${tournamentId}/fixtures/generate`,
        method: 'POST',
        body: { start_date: startDate, times, dry_run: dryRun },
      }),
      transformResponse: parseGeneratedFixtures,
      invalidatesTags: (_r, _e, { tournamentId, dryRun }) =>
        dryRun
          ? []
          : [
              { type: 'Match', id: `TOURNAMENT_${tournamentId}` },
              { type: 'Match', id: 'MY_LIST' },
              { type: 'Tournament', id: tournamentId },
              { type: 'Tournament', id: 'LIST' },
            ],
    }),

    /** Organizer reschedule — PATCH /matches/:id (pre-toss only). */
    updateFixture: builder.mutation<
      string | undefined,
      { tournamentId: number; matchId: number; body: FixtureUpdateBody }
    >({
      query: ({ matchId, body }) => ({ url: `/matches/${matchId}`, method: 'PATCH', body }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId, matchId }) => [
        { type: 'Match', id: `TOURNAMENT_${tournamentId}` },
        { type: 'Match', id: matchId },
        { type: 'Match', id: 'MY_LIST' },
      ],
    }),

    /** Organizer removes an unstarted fixture — DELETE /matches/:id. */
    removeFixture: builder.mutation<string | undefined, { tournamentId: number; matchId: number }>({
      query: ({ matchId }) => ({ url: `/matches/${matchId}`, method: 'DELETE' }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId }) => [
        { type: 'Match', id: `TOURNAMENT_${tournamentId}` },
        { type: 'Match', id: 'MY_LIST' },
        { type: 'Tournament', id: tournamentId },
        { type: 'Tournament', id: 'LIST' },
      ],
    }),

    likeTournament: builder.mutation<TournamentReactionCounts, number>({
      query: (tournamentId) => ({
        url: `/tournaments/${tournamentId}/like`,
        method: 'POST',
      }),
      transformResponse: (raw: unknown) => parseReactionCounts(raw),
    }),

    dislikeTournament: builder.mutation<TournamentReactionCounts, number>({
      query: (tournamentId) => ({
        url: `/tournaments/${tournamentId}/dislike`,
        method: 'POST',
      }),
      transformResponse: (raw: unknown) => parseReactionCounts(raw),
    }),

    shareTournament: builder.mutation<TournamentReactionCounts, number>({
      query: (tournamentId) => ({
        url: `/tournaments/${tournamentId}/share`,
        method: 'POST',
      }),
      transformResponse: (raw: unknown) => parseReactionCounts(raw),
    }),

    /** Teams attached to a tournament — GET /tournaments/:id/teams */
    getTournamentTeams: builder.query<TournamentTeam[], number>({
      query: (tournamentId) => `/tournaments/${tournamentId}/teams`,
      transformResponse: mapTournamentTeams,
      providesTags: (_r, _e, tournamentId) => [
        { type: 'Team', id: `TOURNAMENT_${tournamentId}` },
        { type: 'Tournament', id: tournamentId },
      ],
    }),

    /** Squad conflict UI — GET /tournaments/:id/squad-occupancy. */
    getTournamentSquadOccupancy: builder.query<
      SquadOccupancy[],
      { tournamentId: number; excludeTeamId?: number | undefined }
    >({
      query: ({ tournamentId, excludeTeamId }) => ({
        url: `/tournaments/${tournamentId}/squad-occupancy`,
        ...(excludeTeamId != null ? { params: { exclude_team_id: excludeTeamId } } : {}),
      }),
      transformResponse: (raw: unknown) => parseSquadOccupancy(raw),
      providesTags: (_r, _e, { tournamentId }) => [{ type: 'TournamentSquadOccupancy', id: tournamentId }],
    }),

    /** Instant create — no consumer DELETE tournament route. */
    createTournament: builder.mutation<MutationResult<Tournament>, CreateTournamentInput>({
      query: (body) => ({ url: '/tournaments', method: 'POST', body: toWireBody(body) }),
      transformResponse: mapTournamentMutation,
      invalidatesTags: [
        { type: 'Tournament', id: 'LIST' },
        { type: 'Tournament', id: 'DISCOVER' },
      ],
    }),

    /** Organizer edit — PATCH /tournaments/:id. */
    updateTournament: builder.mutation<
      MutationResult<Tournament>,
      { tournamentId: number; input: UpdateTournamentInput }
    >({
      query: ({ tournamentId, input }) => ({
        url: `/tournaments/${tournamentId}`,
        method: 'PATCH',
        body: updateToWireBody(input),
      }),
      transformResponse: mapTournamentMutation,
      invalidatesTags: (_r, _e, { tournamentId }) => [
        { type: 'Tournament', id: tournamentId },
        { type: 'Tournament', id: 'LIST' },
        { type: 'Tournament', id: 'DISCOVER' },
        { type: 'TournamentStandings', id: tournamentId },
      ],
    }),

    /** Search clubs — GET /teams?search=… (attach typeahead). */
    searchTeams: builder.query<TournamentTeam[], string>({
      query: (search) => ({
        url: '/teams',
        params: search.trim() ? { search: search.trim() } : {},
      }),
      transformResponse: mapTournamentTeams,
      providesTags: [{ type: 'Team', id: 'LIST' }],
    }),

    /** Teams I own (clubs + Quick Match sides) — GET /teams?mine=1. */
    getMyTeams: builder.query<TournamentTeam[], string>({
      query: (search) => ({
        url: '/teams',
        params: { mine: 1, ...(search.trim() ? { search: search.trim() } : {}) },
      }),
      transformResponse: mapTournamentTeams,
      providesTags: [{ type: 'Team', id: 'LIST' }],
    }),

    /** Create club — POST /teams. */
    createTeam: builder.mutation<MutationResult<TournamentTeam>, CreateTeamInput>({
      query: (body) => ({ url: '/teams', method: 'POST', body: createTeamToWire(body) }),
      transformResponse: mapTeamMutation,
      invalidatesTags: [{ type: 'Team', id: 'LIST' }],
    }),

    /** Attach clubs — POST /tournaments/:id/teams. */
    attachTeamsToTournament: builder.mutation<
      string | undefined,
      { tournamentId: number; teamIds: number[]; groupIndex?: number | undefined }
    >({
      query: ({ tournamentId, teamIds, groupIndex }) => ({
        url: `/tournaments/${tournamentId}/teams`,
        method: 'POST',
        body: {
          team_ids: teamIds,
          ...(groupIndex != null ? { group_index: groupIndex } : {}),
        },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId }) => [
        { type: 'Team', id: `TOURNAMENT_${tournamentId}` },
        { type: 'Tournament', id: tournamentId },
        { type: 'Tournament', id: 'LIST' },
      ],
    }),

    /** Detach club — DELETE /tournaments/:id/teams/:teamId. */
    removeTeamFromTournament: builder.mutation<string | undefined, { tournamentId: number; teamId: number }>({
      query: ({ tournamentId, teamId }) => ({
        url: `/tournaments/${tournamentId}/teams/${teamId}`,
        method: 'DELETE',
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId }) => [
        { type: 'Team', id: `TOURNAMENT_${tournamentId}` },
        { type: 'Tournament', id: tournamentId },
        { type: 'Tournament', id: 'LIST' },
        { type: 'TournamentSquadOccupancy', id: tournamentId },
      ],
    }),

    /** Move a club to another group — PATCH /tournaments/:id/teams/:teamId (only before it has fixtures). */
    moveTournamentTeam: builder.mutation<
      string | undefined,
      { tournamentId: number; teamId: number; groupIndex: number }
    >({
      query: ({ tournamentId, teamId, groupIndex }) => ({
        url: `/tournaments/${tournamentId}/teams/${teamId}`,
        method: 'PATCH',
        body: { group_index: groupIndex },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId }) => [
        { type: 'Team', id: `TOURNAMENT_${tournamentId}` },
        { type: 'TournamentStandings', id: tournamentId },
      ],
    }),

    /** Points table — GET /tournaments/:id/standings (flat or groups). */
    getTournamentStandings: builder.query<TournamentStandings, number>({
      query: (tournamentId) => `/tournaments/${tournamentId}/standings`,
      transformResponse: parseTournamentStandings,
      providesTags: (_r, _e, tournamentId) => [{ type: 'TournamentStandings', id: tournamentId }],
    }),

    /** Season leaderboards — GET /tournaments/:id/season-stats. */
    getTournamentSeasonStats: builder.query<TournamentSeasonStats, number>({
      query: (tournamentId) => `/tournaments/${tournamentId}/season-stats`,
      transformResponse: parseTournamentSeasonStats,
      providesTags: (_r, _e, tournamentId) => [{ type: 'TournamentSeasonStats', id: tournamentId }],
    }),
  }),
});

/** Last page loaded of the public scorecard feed. */
export function selectLoadedMatchFeedPage(state: RootState, tournamentId: number | null): number | undefined {
  return tournamentsApi.endpoints.getMatchFeed.select({ tournamentId, page: 1 })(state).originalArgs?.page;
}

export const {
  useGetTournamentsQuery,
  useGetDiscoverTournamentsQuery,
  useGetMatchFeedQuery,
  useGetTournamentQuery,
  useGetTournamentTeamsQuery,
  useGetTournamentMatchesQuery,
  useGetTournamentSquadOccupancyQuery,
  useCreateTournamentMutation,
  useGetMyTeamsQuery,
  useSearchTeamsQuery,
  useCreateTeamMutation,
  useAttachTeamsToTournamentMutation,
  useRemoveTeamFromTournamentMutation,
  useMoveTournamentTeamMutation,
  useLikeTournamentMutation,
  useDislikeTournamentMutation,
  useShareTournamentMutation,
  useGetTournamentStandingsQuery,
  useGetTournamentSeasonStatsQuery,
  useUpdateFixtureMutation,
  useGenerateFixturesMutation,
  useUpdateTournamentMutation,
  useRemoveFixtureMutation,
} = tournamentsApi;

/** Re-export for tests that assert wire parsing. */

export type { TournamentWire };
