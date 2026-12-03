import { baseApi } from '@/shared/api/baseApi';
import { unwrapMessage } from '@/shared/api/unwrap';

import {
  type MatchSquadDetail,
  parseMatchSquad,
  parseTeamSquad,
  parseTournamentTeamSquad,
  type TeamSquadPlayer,
} from '../model/squadSchemas';

export const matchSquadApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Team-level roster — GET /teams/:id/squad (candidates for Declare XI + organizer squad editor). */
    getTeamSquad: builder.query<TeamSquadPlayer[], number>({
      query: (teamId) => ({ url: `/teams/${teamId}/squad` }),
      transformResponse: (raw: unknown) => parseTeamSquad(raw),
      providesTags: (_r, _e, teamId) => [
        { type: 'TeamSquad', id: teamId },
        { type: 'Match', id: `TEAM_SQUAD_${teamId}` },
      ],
    }),

    /**
     * Players a side can pick from: this tournament's squad for tournament fixtures,
     * the club roster (GET /teams/:id/squad) for quick matches.
     */
    getSquadPool: builder.query<TeamSquadPlayer[], { teamId: number; tournamentId: number | null }>({
      query: ({ teamId, tournamentId }) => ({
        url: tournamentId != null ? `/tournaments/${tournamentId}/teams/${teamId}/squad` : `/teams/${teamId}/squad`,
      }),
      transformResponse: (raw: unknown, _meta, { tournamentId }) =>
        tournamentId != null ? parseTournamentTeamSquad(raw) : parseTeamSquad(raw),
      providesTags: (_r, _e, { teamId, tournamentId }) => [
        { type: 'TeamSquad', id: tournamentId != null ? `T${tournamentId}-${teamId}` : teamId },
        { type: 'Match', id: `TEAM_SQUAD_${teamId}` },
      ],
    }),

    /** Replace this tournament's squad — PUT /tournaments/:id/teams/:team/squad. Club roster untouched. */
    updateTournamentTeamSquad: builder.mutation<
      string | undefined,
      { tournamentId: number; teamId: number; playerIds: number[] }
    >({
      query: ({ tournamentId, teamId, playerIds }) => ({
        url: `/tournaments/${tournamentId}/teams/${teamId}/squad`,
        method: 'PUT',
        body: { player_ids: playerIds },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId, teamId }) => [
        { type: 'TeamSquad', id: `T${tournamentId}-${teamId}` },
        { type: 'Match', id: `TEAM_SQUAD_${teamId}` },
        { type: 'TournamentSquadOccupancy', id: tournamentId },
        { type: 'Team', id: `TOURNAMENT_${tournamentId}` },
      ],
    }),

    /** Follow the club roster again — DELETE /tournaments/:id/teams/:team/squad. */
    resetTournamentTeamSquad: builder.mutation<string | undefined, { tournamentId: number; teamId: number }>({
      query: ({ tournamentId, teamId }) => ({
        url: `/tournaments/${tournamentId}/teams/${teamId}/squad`,
        method: 'DELETE',
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { tournamentId, teamId }) => [
        { type: 'TeamSquad', id: `T${tournamentId}-${teamId}` },
        { type: 'Match', id: `TEAM_SQUAD_${teamId}` },
        { type: 'TournamentSquadOccupancy', id: tournamentId },
        { type: 'Team', id: `TOURNAMENT_${tournamentId}` },
      ],
    }),

    /** Announced match squad + C/WK — GET /matches/:id/teams/:teamId/squad. */
    getMatchTeamSquad: builder.query<MatchSquadDetail, { matchId: number; teamId: number }>({
      query: ({ matchId, teamId }) => ({ url: `/matches/${matchId}/teams/${teamId}/squad` }),
      transformResponse: (raw: unknown) => parseMatchSquad(raw),
      providesTags: (_r, _e, { matchId, teamId }) => [{ type: 'Match', id: `${matchId}-team-${teamId}` }],
    }),

    /** Announce match squad — POST /matches/:id/teams/:teamId/squad (app useSquadPersistence). */
    storeMatchSquad: builder.mutation<string | undefined, { matchId: number; teamId: number; playerIds: number[] }>({
      query: ({ matchId, teamId, playerIds }) => ({
        url: `/matches/${matchId}/teams/${teamId}/squad`,
        method: 'POST',
        body: { player_ids: playerIds },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { matchId, teamId }) => [
        { type: 'Match', id: matchId },
        { type: 'Match', id: `${matchId}-team-${teamId}` },
      ],
    }),

    /** Playing XI — POST /matches/:id/teams/:teamId/playing-eleven. */
    storePlayingEleven: builder.mutation<string | undefined, { matchId: number; teamId: number; playerIds: number[] }>({
      query: ({ matchId, teamId, playerIds }) => ({
        url: `/matches/${matchId}/teams/${teamId}/playing-eleven`,
        method: 'POST',
        body: { player_ids: playerIds },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { matchId, teamId }) => [
        { type: 'MatchState', id: matchId },
        { type: 'Scorecard', id: matchId },
        { type: 'Match', id: `${matchId}-xi-${teamId}` },
        { type: 'Match', id: matchId },
      ],
    }),

    updateMatchCaptain: builder.mutation<string | undefined, { matchId: number; teamId: number; captainId: number }>({
      query: ({ matchId, teamId, captainId }) => ({
        url: `/matches/${matchId}/captain`,
        method: 'PATCH',
        body: { team_id: teamId, captain_id: captainId },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { matchId, teamId }) => [
        { type: 'Match', id: matchId },
        { type: 'Match', id: `${matchId}-team-${teamId}` },
      ],
    }),

    updateMatchWicketKeeper: builder.mutation<
      string | undefined,
      { matchId: number; teamId: number; wicketKeeperId: number }
    >({
      query: ({ matchId, teamId, wicketKeeperId }) => ({
        url: `/matches/${matchId}/wicket-keeper`,
        method: 'PATCH',
        body: { team_id: teamId, wicket_keeper_id: wicketKeeperId },
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
      invalidatesTags: (_r, _e, { matchId, teamId }) => [
        { type: 'Match', id: matchId },
        { type: 'Match', id: `${matchId}-team-${teamId}` },
      ],
    }),
  }),
});

export const {
  useGetSquadPoolQuery,
  useLazyGetTeamSquadQuery,
  useResetTournamentTeamSquadMutation,
  useUpdateTournamentTeamSquadMutation,
  useGetMatchTeamSquadQuery,
  useStoreMatchSquadMutation,
  useStorePlayingElevenMutation,
  useUpdateMatchCaptainMutation,
  useUpdateMatchWicketKeeperMutation,
} = matchSquadApi;
