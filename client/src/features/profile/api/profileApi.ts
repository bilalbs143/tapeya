import { z } from 'zod';

import { type SuggestedUser, suggestedUserWireSchema, toSuggestedUser } from '@/features/explore';

import { baseApi } from '@/shared/api/baseApi';
import { LIST_KEEP_S } from '@/shared/api/listCache';
import { mergeCursorPages } from '@/shared/api/mergeCursorPages';
import type { CursorPage } from '@/shared/api/types';
import { unwrapCursorPage, unwrapData, unwrapList } from '@/shared/api/unwrap';
import type { RootState } from '@/shared/store/store';

import type { FollowListKind } from '../lib/followList';
import { type PublicProfile, publicProfileWireSchema, toPublicProfile } from '../model/schemas';

function mapProfile(raw: unknown): PublicProfile {
  return toPublicProfile(unwrapData(publicProfileWireSchema)(raw));
}

/** Lookup row — `GET /users/lookup` (squad/typeahead; nickname resolve). */

const lookupUserWireSchema = z.object({
  id: z.number(),
  name: z.string().nullable().optional(),
  nickname: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  playing_role: z.string().nullable().optional(),
  playing_role_enum: z.string().nullable().optional(),
});
export type LookupUser = {
  id: number;
  name: string | null;
  nickname: string | null;
  phone: string | null;
  playingRole: string | null;
  playingRoleEnum: string | null;
};

function mapLookup(raw: unknown): LookupUser[] {
  return unwrapList(lookupUserWireSchema)(raw).map((u) => ({
    id: u.id,
    name: u.name ?? null,
    nickname: u.nickname ?? null,
    phone: u.phone ?? null,
    playingRole: u.playing_role ?? null,
    playingRoleEnum: u.playing_role_enum ?? null,
  }));
}

const mapFollowListPage = unwrapCursorPage(suggestedUserWireSchema, toSuggestedUser);

type FollowListArg = {
  userId: number;
  kind: FollowListKind;
  cursor?: string | undefined;
  perPage?: number | undefined;
};

export const profileApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getUserProfile: builder.query<PublicProfile, number>({
      query: (userId) => `/users/${userId}/profile`,
      transformResponse: mapProfile,
      providesTags: (_r, _e, userId) => [{ type: 'User', id: userId }],
    }),
    /** Resolve nickname → id via typeahead; caller picks exact nickname match. */
    lookupUsers: builder.query<LookupUser[], string>({
      query: (search) => ({
        url: '/users/lookup',
        params: { search },
      }),
      transformResponse: mapLookup,
    }),
    /** Walk-ups this scorer already created — GET /users/lookup?mine=1. */
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- RTK Query no-arg query
    lookupMyUsers: builder.query<LookupUser[], void>({
      query: () => ({
        url: '/users/lookup',
        params: { mine: 1 },
      }),
      transformResponse: mapLookup,
    }),

    /** Profile Followers / Following hubs — cursor infinite list. */
    getUserFollowList: builder.query<CursorPage<SuggestedUser>, FollowListArg>({
      query: ({ userId, kind, cursor, perPage = 20 }) => ({
        url: `/users/${userId}/${kind}`,
        params: { cursor: cursor ?? undefined, per_page: perPage },
      }),
      transformResponse: mapFollowListPage,
      serializeQueryArgs: ({ endpointName, queryArgs }) => `${endpointName}(${queryArgs.userId}:${queryArgs.kind})`,
      merge: mergeCursorPages,
      forceRefetch: ({ currentArg, previousArg }) =>
        currentArg?.userId !== previousArg?.userId ||
        currentArg?.kind !== previousArg?.kind ||
        currentArg?.cursor !== previousArg?.cursor ||
        (currentArg?.perPage ?? 20) !== (previousArg?.perPage ?? 20),
      keepUnusedDataFor: LIST_KEEP_S,
      providesTags: (_r, _e, arg) => [{ type: 'User', id: `FOLLOW_${arg.kind.toUpperCase()}_${arg.userId}` }],
    }),
  }),
});

/** Cursor of the last page loaded of a Followers / Following list. */
export function selectLoadedFollowCursor(
  state: RootState,
  list: { userId: number; kind: FollowListKind } | null
): string | undefined {
  if (!list) return undefined;
  return profileApi.endpoints.getUserFollowList.select(list)(state).originalArgs?.cursor;
}

export const { useGetUserProfileQuery, useLookupUsersQuery, useLookupMyUsersQuery, useGetUserFollowListQuery } =
  profileApi;
