import { z } from 'zod';

import { baseApi } from '@/shared/api/baseApi';
import { patchFollowing } from '@/shared/api/cachedLists';
import { LIST_KEEP_S } from '@/shared/api/listCache';
import { unwrapData, unwrapList } from '@/shared/api/unwrap';
import { selectUserId } from '@/shared/store/authSlice';

import {
  type FollowResult,
  followResultWireSchema,
  searchUserWireSchema,
  type SuggestedUser,
  suggestedUserWireSchema,
  toFollowResult,
  toSearchSuggestedUser,
  toSuggestedUser,
} from '../model/schemas';

function mapSuggestions(raw: unknown): SuggestedUser[] {
  return unwrapList(suggestedUserWireSchema)(raw).map(toSuggestedUser);
}

function mapSearchUsers(raw: unknown): SuggestedUser[] {
  return unwrapList(searchUserWireSchema)(raw).map(toSearchSuggestedUser);
}

function mapFollow(raw: unknown): FollowResult {
  return toFollowResult(unwrapData(followResultWireSchema)(raw));
}

type SuggestionsArg = { limit?: number | undefined };

/** Same reason set as post reports — `UserSafetyController`. */
export type SafetyReportReason = 'spam' | 'harassment' | 'inappropriate' | 'violence' | 'copyright' | 'other';

const blockResultSchema = z.object({
  blocked: z.boolean(),
});

const userReportResultSchema = z.object({
  reported: z.boolean(),
});

export type BlockResult = { blocked: boolean };
export type UserReportResult = { reported: boolean };

type BlockUserArg = {
  userId: number;
  reason?: SafetyReportReason | undefined;
  details?: string | undefined;
};

type ReportUserArg = {
  userId: number;
  reason: SafetyReportReason;
  details?: string | undefined;
};

export const exploreApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Ranked who-to-follow — Explore rail, Discover page, Following empty CTA. */
    getSuggestedUsers: builder.query<SuggestedUser[], SuggestionsArg>({
      query: (arg = {}) => ({
        url: '/users/suggestions',
        params: { limit: arg.limit ?? 20 },
      }),
      transformResponse: mapSuggestions,
      serializeQueryArgs: ({ endpointName }) => endpointName,
      keepUnusedDataFor: LIST_KEEP_S,
      providesTags: [{ type: 'User', id: 'SUGGESTIONS' }],
    }),

    /** App-user directory for Discover search — followed first. */
    searchUsers: builder.query<SuggestedUser[], string>({
      query: (q) => ({
        url: '/users/search',
        params: { q },
      }),
      transformResponse: mapSearchUsers,
      providesTags: [{ type: 'User', id: 'SEARCH' }],
    }),

    followUser: builder.mutation<FollowResult, number>({
      query: (userId) => ({ url: `/users/${userId}/follow`, method: 'POST' }),
      transformResponse: mapFollow,
      invalidatesTags: (_r, _e, userId) => [
        { type: 'User', id: userId },
        { type: 'User', id: 'SUGGESTIONS' },
        { type: 'User', id: 'SEARCH' },
        { type: 'User', id: `FOLLOW_FOLLOWERS_${userId}` },
        { type: 'User', id: 'ME' },
      ],
      async onQueryStarted(userId, { dispatch, getState, queryFulfilled }) {
        const patches = dispatch(patchFollowing(userId, true));
        try {
          const { data } = await queryFulfilled;
          dispatch(patchFollowing(userId, data.following));
          // Adds a row to your own Following list. Unfollowing keeps the row, now with a Follow button.
          const me = selectUserId(getState() as unknown as Parameters<typeof selectUserId>[0]);
          dispatch(exploreApi.util.invalidateTags([{ type: 'User', id: `FOLLOW_FOLLOWING_${me}` }]));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),

    unfollowUser: builder.mutation<FollowResult, number>({
      query: (userId) => ({ url: `/users/${userId}/follow`, method: 'DELETE' }),
      transformResponse: mapFollow,
      invalidatesTags: (_r, _e, userId) => [
        { type: 'User', id: userId },
        { type: 'User', id: 'SUGGESTIONS' },
        { type: 'User', id: 'SEARCH' },
        { type: 'User', id: `FOLLOW_FOLLOWERS_${userId}` },
        { type: 'User', id: 'ME' },
      ],
      async onQueryStarted(userId, { dispatch, queryFulfilled }) {
        const patches = dispatch(patchFollowing(userId, false));
        try {
          const { data } = await queryFulfilled;
          dispatch(patchFollowing(userId, data.following));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),

    /** Guideline 1.2 — hide author content from the blocker’s feeds. */
    blockUser: builder.mutation<BlockResult, BlockUserArg>({
      query: ({ userId, reason, details }) => ({
        url: `/users/${userId}/block`,
        method: 'POST',
        body: {
          reason: reason ?? 'other',
          details: details || undefined,
        },
      }),
      transformResponse: (raw): BlockResult => {
        const data = unwrapData(blockResultSchema)(raw);
        return { blocked: data.blocked };
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'User', id: arg.userId },
        { type: 'User', id: 'SUGGESTIONS' },
        'Post',
        'Reel',
      ],
    }),

    unblockUser: builder.mutation<BlockResult, number>({
      query: (userId) => ({ url: `/users/${userId}/block`, method: 'DELETE' }),
      transformResponse: (raw): BlockResult => {
        const data = unwrapData(blockResultSchema)(raw);
        return { blocked: data.blocked };
      },
      invalidatesTags: (_r, _e, userId) => [
        { type: 'User', id: userId },
        { type: 'User', id: 'SUGGESTIONS' },
        'Post',
        'Reel',
      ],
    }),

    reportUser: builder.mutation<UserReportResult, ReportUserArg>({
      query: ({ userId, reason, details }) => ({
        url: `/users/${userId}/report`,
        method: 'POST',
        body: {
          reason,
          details: details || undefined,
        },
      }),
      transformResponse: (raw): UserReportResult => {
        const data = unwrapData(userReportResultSchema)(raw);
        return { reported: data.reported };
      },
    }),
  }),
});

export const {
  useGetSuggestedUsersQuery,
  useSearchUsersQuery,
  useFollowUserMutation,
  useUnfollowUserMutation,
  useBlockUserMutation,
  useUnblockUserMutation,
  useReportUserMutation,
} = exploreApi;
