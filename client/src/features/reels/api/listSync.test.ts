import { configureStore } from '@reduxjs/toolkit';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';

import { exploreApi } from '@/features/explore/api/exploreApi';
import { feedApi } from '@/features/feed/api/feedApi';

import { baseApi, endSession } from '@/shared/api/baseApi';
import { env } from '@/shared/config/env';
import { authReducer } from '@/shared/store/authSlice';

import { server } from '@/test/server';

import { reelsApi } from './reelsApi';

const REEL = 3;

const repostWire = {
  id: 900,
  type: 'text',
  status: 'published',
  visibility: 'public',
  caption: null,
  title: null,
  body: 'Again!',
  background_id: null,
  duration_ms: null,
  cover_url: null,
  media: [],
  playback: null,
  repost_of: null,
  counts: { likes: 0, comments: 0, views: 0, saves: 0, shares: 0, reposts: 0 },
  viewer: { liked: false, saved: false, following_creator: false },
  creator: null,
  published_at: null,
  created_at: null,
};

/** Feed and reel lists loaded, then left: they stay cached for Back. */
async function loadLists() {
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(baseApi.middleware),
  });
  const queries = [
    store.dispatch(feedApi.endpoints.getFeed.initiate({ tab: 'explore' })),
    store.dispatch(feedApi.endpoints.getFeed.initiate({ tab: 'mine' })),
    store.dispatch(reelsApi.endpoints.getReels.initiate({ tab: 'explore' })),
  ];
  await Promise.all(queries);
  for (const query of queries) query.unsubscribe();
  return {
    store,
    post: () =>
      feedApi.endpoints.getFeed
        .select({ tab: 'explore' })(store.getState() as never)
        .data?.items.find((p) => p.id === REEL),
    reel: () =>
      reelsApi.endpoints.getReels
        .select({ tab: 'explore' })(store.getState() as never)
        .data?.items.find((r) => r.id === REEL),
  };
}

it('shows a reel liked in the player as liked in the feed', async () => {
  const { store, post } = await loadLists();
  expect(post()?.liked).toBe(false);
  await store.dispatch(reelsApi.endpoints.likeReel.initiate(REEL));
  expect(post()).toMatchObject({ liked: true, counts: { likes: 13 } });
});

it('shows a follow made on another screen on that author’s posts and reels', async () => {
  const { store, post, reel } = await loadLists();
  const [poster, reeler] = [post()?.author.id, reel()?.author.id];
  if (!poster || !reeler) throw new Error('fixtures have no authors');
  for (const id of [poster, reeler]) await store.dispatch(exploreApi.endpoints.followUser.initiate(id));
  expect(post()?.author.following).toBe(true);
  expect(reel()?.author.following).toBe(true);
});

it('keeps the feed cached through a repost, and adds the repost to Mine', async () => {
  const { store, post } = await loadLists();
  server.use(
    http.post(`${env.VITE_API_URL}/posts/:id/repost`, () => HttpResponse.json({ data: repostWire, type: 'SUCCESS' }))
  );
  await store.dispatch(feedApi.endpoints.repostPost.initiate({ postId: REEL }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(post()?.counts.reposts).toBe(1);
  const mine = feedApi.endpoints.getFeed.select({ tab: 'mine' })(store.getState() as never).data;
  expect(mine?.items[0]?.id).toBe(repostWire.id);
});

it('takes a deleted reel out of the feed and reel lists, keeping the rest', async () => {
  const { store, post, reel } = await loadLists();
  server.use(http.delete(`${env.VITE_API_URL}/posts/:id`, () => HttpResponse.json({ message: 'ok', type: 'SUCCESS' })));
  await store.dispatch(feedApi.endpoints.deletePost.initiate({ id: REEL, authorId: 7 }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(post()).toBeUndefined();
  expect(reel()).toBeUndefined();
  const { data } = reelsApi.endpoints.getReels.select({ tab: 'explore' })(store.getState() as never);
  expect(data?.items.map((r) => r.id)).toEqual([4]);
});

it('drops every cached list when the session ends', async () => {
  const { store } = await loadLists();
  await endSession(store.dispatch);
  const { api } = store.getState();
  expect(Object.values(api.queries).filter((q) => q?.data)).toEqual([]);
});
