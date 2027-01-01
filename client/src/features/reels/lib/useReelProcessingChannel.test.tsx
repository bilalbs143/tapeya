// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { baseApi } from '@/shared/api/baseApi';
import type { CursorPage } from '@/shared/api/types';
import { authReducer, setCredentials } from '@/shared/store/authSlice';

import { reelsApi } from '../api/reelsApi';
import { type Reel, type ReelWire, toDomain } from '../model/schemas';

const realtime = vi.hoisted(() => {
  const handlers = new Map<string, (raw: unknown) => void>();
  const channel = {
    listen: vi.fn((event: string, cb: (raw: unknown) => void) => {
      handlers.set(event, cb);
      return channel;
    }),
    stopListening: vi.fn((event: string) => {
      handlers.delete(event);
      return channel;
    }),
  };
  const client = { private: vi.fn(() => channel), leave: vi.fn() };
  return { handlers, channel, client };
});

vi.mock('@/shared/config/realtime', () => ({
  isRealtimeConfigured: () => true,
  acquireRealtimeClient: () => realtime.client,
  releaseRealtimeClient: vi.fn(),
}));

import { parseReelProcessingUpdate, patchReelProcessing, useReelProcessingChannel } from './useReelProcessingChannel';

const OWNER = 2;

function reel(id: number, overrides: Partial<ReelWire> = {}): Reel {
  return toDomain({
    id,
    caption: 'New reel',
    status: 'processing',
    duration_ms: 12000,
    cover_url: null,
    playback: {
      type: 'original',
      poster_url: null,
      url: 'https://cdn.test/original.mp4',
      hls_url: null,
      is_processed: false,
    },
    counts: { likes: 0, comments: 0, views: 0, saves: 0, shares: 0 },
    viewer: { liked: false, saved: false, following_creator: false },
    creator: { id: OWNER, name: 'Owner', nickname: 'own', avatar_url: null },
    hashtags: [],
    ...overrides,
  });
}

function page(items: Reel[]): CursorPage<Reel> {
  return { items, nextCursor: null, prevCursor: null, hasMore: false, perPage: 10 };
}

async function makeStore() {
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
  await Promise.all([
    store.dispatch(reelsApi.util.upsertQueryData('getReel', 7, reel(7))),
    store.dispatch(reelsApi.util.upsertQueryData('getReels', { tab: 'mine' }, page([reel(7), reel(8)]))),
    store.dispatch(reelsApi.util.upsertQueryData('getReels', { tab: 'explore', after: 6 }, page([reel(7)]))),
    store.dispatch(reelsApi.util.upsertQueryData('getUserReels', { userId: OWNER }, page([reel(7)]))),
  ]);
  return store;
}

const event = {
  post_id: 7,
  status: 'ready',
  playback: {
    type: 'hls',
    url: 'https://cdn.test/master.m3u8',
    poster_url: 'https://cdn.test/poster.webp',
    hls_url: 'https://cdn.test/master.m3u8',
    is_processed: true,
  },
};

describe('parseReelProcessingUpdate', () => {
  it('maps id, status and poster', () => {
    expect(parseReelProcessingUpdate(event)).toEqual({
      id: 7,
      status: 'ready',
      posterUrl: 'https://cdn.test/poster.webp',
    });
  });

  it('rejects malformed payloads', () => {
    expect(parseReelProcessingUpdate({ status: 'ready' })).toBeNull();
  });
});

describe('patchReelProcessing', () => {
  it('patches poster + status in detail, feed tab and owner grid — never playback', async () => {
    const store = await makeStore();
    const update = parseReelProcessingUpdate(event);
    if (!update) throw new Error('parse failed');
    patchReelProcessing(store.dispatch, update, OWNER);

    const state = store.getState();
    const detail = reelsApi.endpoints.getReel.select(7)(state).data;
    const mine = reelsApi.endpoints.getReels.select({ tab: 'mine' })(state).data;
    const after = reelsApi.endpoints.getReels.select({ tab: 'explore', after: 6 })(state).data;
    const grid = reelsApi.endpoints.getUserReels.select({ userId: OWNER })(state).data;

    for (const r of [detail, mine?.items[0], after?.items[0], grid?.items[0]]) {
      expect(r?.posterUrl).toBe('https://cdn.test/poster.webp');
      expect(r?.status).toBe('ready');
      // Playing source untouched: no src swap under a playing reel.
      expect(r?.playback.url).toBe('https://cdn.test/original.mp4');
      expect(r?.playback.hlsUrl).toBeNull();
    }
    expect(mine?.items[1]?.posterUrl).toBeNull();
  });

  it('never clears an existing poster with a null one', async () => {
    const store = await makeStore();
    patchReelProcessing(store.dispatch, { id: 7, status: null, posterUrl: 'https://cdn.test/a.webp' }, OWNER);
    patchReelProcessing(store.dispatch, { id: 7, status: 'ready', posterUrl: null }, OWNER);
    expect(reelsApi.endpoints.getReel.select(7)(store.getState()).data?.posterUrl).toBe('https://cdn.test/a.webp');
  });
});

describe('useReelProcessingChannel', () => {
  beforeEach(() => {
    realtime.handlers.clear();
    vi.clearAllMocks();
  });

  function wrap(store: Awaited<ReturnType<typeof makeStore>>) {
    function Wrapper({ children }: { children: ReactNode }) {
      return <Provider store={store}>{children}</Provider>;
    }
    return Wrapper;
  }

  it('does nothing while signed out', async () => {
    renderHook(() => useReelProcessingChannel(), { wrapper: wrap(await makeStore()) });
    expect(realtime.client.private).not.toHaveBeenCalled();
  });

  it('listens on the owner channel, patches cache, and only stops its own listener', async () => {
    const store = await makeStore();
    store.dispatch(setCredentials({ accessToken: 't', userId: OWNER }));
    const { unmount } = renderHook(() => useReelProcessingChannel(), { wrapper: wrap(store) });

    expect(realtime.client.private).toHaveBeenCalledWith(`App.Models.User.${OWNER}`);
    realtime.handlers.get('.reel.processing.updated')?.(event);
    expect(reelsApi.endpoints.getReel.select(7)(store.getState()).data?.posterUrl).toBe('https://cdn.test/poster.webp');

    unmount();
    expect(realtime.channel.stopListening).toHaveBeenCalledWith('.reel.processing.updated');
    expect(realtime.client.leave).not.toHaveBeenCalled();
  });
});
