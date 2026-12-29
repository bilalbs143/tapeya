import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';

import { baseApi } from './baseApi';

type CachedQuery = { endpointName?: string; originalArgs?: unknown; data?: unknown };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any store that holds `api`
type Dispatch = ThunkDispatch<any, unknown, UnknownAction>;
type Patch = { undo: () => void };
type ItemList = { items: { id: number }[] };
type Authored = { author?: { id: number | null; following?: boolean | undefined } | undefined };

/** Posts and reels share ids: a reel is a video post. */
const POST_LISTS = ['getFeed', 'getUserPosts', 'getReels', 'getUserReels'];

/**
 * Edit every cached result of these endpoints in place. Lists stay cached for Back, so a change made on
 * another screen has to reach them; invalidating a list nobody is showing would drop its loaded pages.
 */
export function patchCachedQueries<T>(endpoints: readonly string[], recipe: (draft: T) => void) {
  return (dispatch: Dispatch, getState: () => unknown): Patch[] => {
    const { queries } = (getState() as { api: { queries: Record<string, CachedQuery | undefined> } }).api;
    return Object.values(queries).flatMap((query) =>
      query?.data !== undefined && query.endpointName && endpoints.includes(query.endpointName)
        ? [
            dispatch(
              baseApi.util.updateQueryData(query.endpointName as never, query.originalArgs as never, recipe as never)
            ) as Patch,
          ]
        : []
    );
  };
}

/** A deleted post or reel, taken out of every list. */
export function removePostFromLists(id: number) {
  return (dispatch: Dispatch): Patch[] => [
    ...dispatch(
      patchCachedQueries<ItemList>(POST_LISTS, (draft) => {
        draft.items = draft.items.filter((item) => item.id !== id);
      })
    ),
    ...dispatch(
      patchCachedQueries<{ id: number }[]>(['getReelBand'], (draft) => {
        const index = draft.findIndex((reel) => reel.id === id);
        if (index >= 0) draft.splice(index, 1);
      })
    ),
  ];
}

type UserRow = { id: number; following: boolean };

/** Follow state of one user: their posts and reels, and their row in the people lists. */
export function patchFollowing(userId: number, following: boolean) {
  const patchAuthor = ({ author }: Authored) => {
    if (author?.id === userId) author.following = following;
  };
  const patchRows = (rows: UserRow[]) => {
    for (const row of rows) if (row.id === userId) row.following = following;
  };
  return (dispatch: Dispatch): Patch[] => [
    ...dispatch(patchCachedQueries<{ items: Authored[] }>(POST_LISTS, (draft) => draft.items.forEach(patchAuthor))),
    ...dispatch(patchCachedQueries<Authored>(['getPost', 'getReel'], patchAuthor)),
    ...dispatch(patchCachedQueries<{ items: UserRow[] }>(['getUserFollowList'], (draft) => patchRows(draft.items))),
    ...dispatch(patchCachedQueries<UserRow[]>(['getSuggestedUsers'], patchRows)),
  ];
}
