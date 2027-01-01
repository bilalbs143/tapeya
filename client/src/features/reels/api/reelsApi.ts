import { z } from 'zod';

import { patchPostInFeeds } from '@/features/feed/api/feedApi';

import { baseApi } from '@/shared/api/baseApi';
import { patchCachedQueries, removePostFromLists } from '@/shared/api/cachedLists';
import { LIST_KEEP_S } from '@/shared/api/listCache';
import { mergeCursorPages } from '@/shared/api/mergeCursorPages';
import type { CursorPage } from '@/shared/api/types';
import { unwrapCursorPage, unwrapData, unwrapMessage } from '@/shared/api/unwrap';
import type { RootState } from '@/shared/store/store';

import {
  PROFILE_REELS_PER_PAGE,
  type Reel,
  REEL_TAB_PATH,
  type ReelTab,
  reelWireSchema,
  toDomain,
} from '../model/schemas';

const likeResultSchema = z.object({
  liked: z.boolean(),
  likes_count: z.number(),
});

const saveResultSchema = z.object({
  saved: z.boolean(),
  saves_count: z.number(),
});

const shareResultSchema = z.object({
  shares_count: z.number(),
});

const reelUploadStatusSchema = z.object({
  session_valid: z.boolean(),
  completed: z.boolean(),
  received_parts: z.array(z.number()),
  status: z.string().nullable().optional(),
});

/** Server view of a multipart upload — lets an interrupted upload resume instead of restarting. */
export type ReelUploadStatus = {
  sessionValid: boolean;
  completed: boolean;
  receivedParts: number[];
  status: string | null;
};

function mapReelPage(raw: unknown): CursorPage<Reel> {
  return unwrapCursorPage(reelWireSchema, toDomain)(raw);
}

function mapReel(raw: unknown): Reel {
  return toDomain(unwrapData(reelWireSchema)(raw));
}

export const reelsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getReels: builder.query<
      CursorPage<Reel>,
      {
        tab: ReelTab;
        /** Explore only: start right after this reel instead of at the top. */
        after?: number | undefined;
        cursor?: string | undefined;
        perPage?: number | undefined;
      }
    >({
      query: ({ tab, after, cursor, perPage = 10 }) => ({
        url: REEL_TAB_PATH[tab],
        params: {
          per_page: perPage,
          ...(cursor ? { cursor } : after ? { after } : {}),
        },
      }),
      transformResponse: mapReelPage,
      // One cache entry per tab and starting reel — cursor and perPage are request-only.
      serializeQueryArgs: ({ endpointName, queryArgs: { tab, after } }) =>
        `${endpointName}(${after ? `${tab}:${after}` : tab})`,
      merge: mergeCursorPages,
      forceRefetch: ({ currentArg, previousArg }) =>
        currentArg?.tab !== previousArg?.tab ||
        currentArg?.after !== previousArg?.after ||
        currentArg?.cursor !== previousArg?.cursor ||
        (currentArg?.perPage ?? 10) !== (previousArg?.perPage ?? 10),
      keepUnusedDataFor: LIST_KEEP_S,
      // Not tagged per reel: a change to one reel would drop every loaded page. Lists are patched in place.
      providesTags: (_r, _e, arg) => [{ type: 'Reel', id: `LIST-${arg.tab}` }],
    }),

    getReel: builder.query<Reel, number>({
      query: (id) => `/reels/${id}`,
      transformResponse: mapReel,
      keepUnusedDataFor: LIST_KEEP_S,
      providesTags: (_r, _e, id) => [{ type: 'Reel', id }],
    }),

    getUserReels: builder.query<
      CursorPage<Reel>,
      { userId: number; cursor?: string | undefined; perPage?: number | undefined }
    >({
      query: ({ userId, cursor, perPage = PROFILE_REELS_PER_PAGE }) => ({
        url: `/users/${userId}/reels`,
        params: { cursor: cursor ?? undefined, per_page: perPage },
      }),
      transformResponse: mapReelPage,
      serializeQueryArgs: ({ endpointName, queryArgs }) => `${endpointName}(${queryArgs.userId})`,
      merge: mergeCursorPages,
      forceRefetch: ({ currentArg, previousArg }) =>
        currentArg?.userId !== previousArg?.userId ||
        currentArg?.cursor !== previousArg?.cursor ||
        (currentArg?.perPage ?? PROFILE_REELS_PER_PAGE) !== (previousArg?.perPage ?? PROFILE_REELS_PER_PAGE),
      keepUnusedDataFor: LIST_KEEP_S,
      providesTags: (_r, _e, arg) => [{ type: 'Reel', id: `USER-${arg.userId}` }],
    }),

    createReel: builder.mutation<Reel, { caption?: string | undefined; client_duration_ms?: number | undefined }>({
      query: (body) => ({ url: '/reels', method: 'POST', body }),
      transformResponse: mapReel,
      // Do not invalidate LIST-mine here — shell is status=uploading with no playback yet.
    }),

    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- delete has no payload
    deleteReel: builder.mutation<void, number | { id: number; authorId?: number | undefined }>({
      query: (arg) => ({ url: `/reels/${typeof arg === 'number' ? arg : arg.id}`, method: 'DELETE' }),
      transformResponse: (raw) => {
        unwrapMessage()(raw);
      },
      async onQueryStarted(arg, { dispatch, queryFulfilled }) {
        const patches = dispatch(removePostFromLists(typeof arg === 'number' ? arg : arg.id));
        try {
          await queryFulfilled;
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
      // Profile counts and the reel itself. The lists are patched above.
      invalidatesTags: (_r, _e, arg) => {
        const { id, authorId } = typeof arg === 'number' ? { id: arg, authorId: undefined } : arg;
        return [
          { type: 'User', id: 'ME' },
          ...(authorId != null ? [{ type: 'User' as const, id: authorId }] : []),
          { type: 'Reel', id },
        ];
      },
    }),

    initReelMultipart: builder.mutation<{ upload_id: string; part_size?: number | undefined }, number>({
      query: (id) => ({ url: `/reels/${id}/upload/init`, method: 'POST' }),
      transformResponse: (raw) =>
        unwrapData(z.object({ upload_id: z.string(), part_size: z.number().optional() }))(raw),
    }),

    completeReelMultipart: builder.mutation<
      Reel,
      {
        id: number;
        uploadId: string;
        totalParts: number;
        filename?: string | undefined;
        contentType?: string | undefined;
      }
    >({
      query: ({ id, uploadId, totalParts, filename, contentType }) => ({
        url: `/reels/${id}/upload/complete`,
        method: 'POST',
        body: {
          upload_id: uploadId,
          total_parts: totalParts,
          filename: filename || undefined,
          content_type: contentType || undefined,
        },
      }),
      transformResponse: mapReel,
      invalidatesTags: [{ type: 'Reel', id: 'LIST-mine' }],
    }),

    // Mutation (not query) on purpose: resume must always hit the server, never a cached answer.
    getReelUploadStatus: builder.mutation<ReelUploadStatus, { id: number; uploadId: string }>({
      query: ({ id, uploadId }) => ({
        url: `/reels/${id}/upload/status`,
        method: 'GET',
        params: { upload_id: uploadId },
      }),
      transformResponse: (raw) => {
        const data = unwrapData(reelUploadStatusSchema)(raw);
        return {
          sessionValid: data.session_valid,
          completed: data.completed,
          receivedParts: data.received_parts,
          status: data.status ?? null,
        };
      },
    }),

    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- abort has no payload
    abortReelMultipart: builder.mutation<void, { id: number; uploadId: string }>({
      query: ({ id, uploadId }) => ({
        url: `/reels/${id}/upload/abort`,
        method: 'POST',
        body: { upload_id: uploadId },
      }),
    }),

    likeReel: builder.mutation<{ liked: boolean; likesCount: number }, number>({
      query: (id) => ({ url: `/posts/${id}/like`, method: 'POST' }),
      transformResponse: (raw) => {
        const data = unwrapData(likeResultSchema)(raw);
        return { liked: data.liked, likesCount: data.likes_count };
      },
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        const patches = patchReelEngagement(dispatch, id, (r) => ({
          ...r,
          liked: true,
          likes: r.liked ? r.likes : r.likes + 1,
        }));
        try {
          const { data } = await queryFulfilled;
          patchReelEngagement(dispatch, id, (r) => ({ ...r, liked: data.liked, likes: data.likesCount }));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),

    unlikeReel: builder.mutation<{ liked: boolean; likesCount: number }, number>({
      query: (id) => ({ url: `/posts/${id}/like`, method: 'DELETE' }),
      transformResponse: (raw) => {
        const data = unwrapData(likeResultSchema)(raw);
        return { liked: data.liked, likesCount: data.likes_count };
      },
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        const patches = patchReelEngagement(dispatch, id, (r) => ({
          ...r,
          liked: false,
          likes: r.liked ? Math.max(0, r.likes - 1) : r.likes,
        }));
        try {
          const { data } = await queryFulfilled;
          patchReelEngagement(dispatch, id, (r) => ({ ...r, liked: data.liked, likes: data.likesCount }));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),

    saveReel: builder.mutation<{ saved: boolean; savesCount: number }, number>({
      query: (id) => ({ url: `/posts/${id}/save`, method: 'POST' }),
      transformResponse: (raw) => {
        const data = unwrapData(saveResultSchema)(raw);
        return { saved: data.saved, savesCount: data.saves_count };
      },
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        const patches = patchReelEngagement(dispatch, id, (r) => ({
          ...r,
          saved: true,
          saves: r.saved ? r.saves : r.saves + 1,
        }));
        try {
          const { data } = await queryFulfilled;
          patchReelEngagement(dispatch, id, (r) => ({ ...r, saved: data.saved, saves: data.savesCount }));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),

    unsaveReel: builder.mutation<{ saved: boolean; savesCount: number }, number>({
      query: (id) => ({ url: `/posts/${id}/save`, method: 'DELETE' }),
      transformResponse: (raw) => {
        const data = unwrapData(saveResultSchema)(raw);
        return { saved: data.saved, savesCount: data.saves_count };
      },
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        const patches = patchReelEngagement(dispatch, id, (r) => ({
          ...r,
          saved: false,
          saves: r.saved ? Math.max(0, r.saves - 1) : r.saves,
        }));
        try {
          const { data } = await queryFulfilled;
          patchReelEngagement(dispatch, id, (r) => ({ ...r, saved: data.saved, saves: data.savesCount }));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),

    shareReel: builder.mutation<{ sharesCount: number }, { id: number; channel: string }>({
      query: ({ id, channel }) => ({
        url: `/posts/${id}/share`,
        method: 'POST',
        body: { channel },
      }),
      transformResponse: (raw) => {
        const data = unwrapData(shareResultSchema)(raw);
        return { sharesCount: data.shares_count };
      },
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        const patches = patchReelEngagement(dispatch, id, (r) => ({
          ...r,
          shares: r.shares + 1,
        }));
        try {
          const { data } = await queryFulfilled;
          patchReelEngagement(dispatch, id, (r) => ({ ...r, shares: data.sharesCount }));
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
    }),
  }),
});

/** Cursor of the last page loaded for a reels tab, or for a user's profile reels. */
export function selectLoadedReelsCursor(
  state: RootState,
  list: { tab: ReelTab; after?: number | undefined } | { userId: number } | null
): string | undefined {
  if (!list) return undefined;
  const { getReels, getUserReels } = reelsApi.endpoints;
  return ('tab' in list ? getReels.select(list)(state) : getUserReels.select(list)(state)).originalArgs?.cursor;
}

/** Optimistic engagement patch for list pages — no-op when cache draft has no `items` yet. */
export function patchReelInPage(
  draft: { items: Reel[] } | null | undefined,
  id: number,
  updater: (reel: Reel) => Reel
) {
  const items = draft?.items;
  if (!items) return;
  const hit = items.find((r) => r.id === id);
  if (hit) Object.assign(hit, updater(hit));
}

export function patchReelDetail(draft: Reel | null | undefined, updater: (reel: Reel) => Reel) {
  if (!draft) return;
  Object.assign(draft, updater(draft));
}

/** Change one or more reels in every loaded list: the feed tabs and each opened profile. */
export function patchReelLists(recipe: (draft: { items: Reel[] }) => void) {
  return patchCachedQueries(['getReels', 'getUserReels'], recipe);
}

type Engagement = Pick<Reel, 'liked' | 'likes' | 'saved' | 'saves' | 'shares'>;

/** The reel lists, the open reel, and the same post in the feed. */
function patchReelEngagement(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- RTK dispatch
  dispatch: any,
  id: number,
  updater: (engagement: Engagement) => Engagement
) {
  const patchReel = (reel: Reel): Reel => ({ ...reel, ...updater(reel) });
  return [
    ...dispatch(patchReelLists((draft) => patchReelInPage(draft, id, patchReel))),
    dispatch(reelsApi.util.updateQueryData('getReel', id, (draft) => patchReelDetail(draft, patchReel))),
    ...patchPostInFeeds(dispatch, id, (post) => {
      const { likes, shares } = post.counts;
      const next = updater({ liked: post.liked, saved: post.saved, likes, shares, saves: 0 }); // A post has no saves count.
      return {
        ...post,
        liked: next.liked,
        saved: next.saved,
        counts: { ...post.counts, likes: next.likes, shares: next.shares },
      };
    }),
  ];
}

export const {
  useGetReelsQuery,
  useGetReelQuery,
  useGetUserReelsQuery,
  useCreateReelMutation,
  useDeleteReelMutation,
  useInitReelMultipartMutation,
  useCompleteReelMultipartMutation,
  useAbortReelMultipartMutation,
  useGetReelUploadStatusMutation,
  useLikeReelMutation,
  useUnlikeReelMutation,
  useSaveReelMutation,
  useUnsaveReelMutation,
  useShareReelMutation,
} = reelsApi;
