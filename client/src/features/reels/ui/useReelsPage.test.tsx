import { useState } from 'react';
import { Route, Routes, useSearchParams } from 'react-router-dom';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { env } from '@/shared/config/env';
import { reelPath } from '@/shared/config/paths';
import { setCredentials } from '@/shared/store/authSlice';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import { reelsApi } from '../api/reelsApi';
import { buildReelPrefetchQueue } from '../lib/useReelPrefetch';
import { PROFILE_REELS_PER_PAGE, type Reel } from '../model/schemas';
import { useReelsPage } from './useReelsPage';

const prefetch = vi.hoisted(() => vi.fn());
vi.mock('../lib/useReelPrefetch', async (original) => ({
  ...((await original()) as object),
  useReelPrefetch: prefetch,
}));

const SARA = 5;
const ME = 9;
let requests: string[] = [];

const wire = (id: number, userId: number) => ({
  id,
  status: 'ready',
  counts: { likes: 1 },
  viewer: { liked: false },
  creator: { id: userId, name: `User ${userId}` },
});

/** Two reels a page; the cursor is the next offset. */
function list(ids: number[], userId: number) {
  return ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    requests.push(`${url.pathname.split('/v1')[1] ?? url.pathname}${url.searchParams.get('cursor') ?? ''}`);
    const after = Number(url.searchParams.get('after') ?? 0);
    const from = Number(url.searchParams.get('cursor') ?? ids.indexOf(after) + 1);
    const next = from + 2 < ids.length ? String(from + 2) : null;
    return HttpResponse.json({
      data: {
        items: ids.slice(from, from + 2).map((id) => wire(id, userId)),
        next_cursor: next,
        prev_cursor: null,
        has_more: next != null,
        per_page: 2,
      },
      type: 'SUCCESS',
    });
  };
}

function Player({ profileId }: { profileId: number | null }) {
  const { ordered, current, isLoading, skip, slideHandlers } = useReelsPage(profileId);
  return (
    <>
      <output aria-label="reels">{isLoading ? 'loading' : ordered.map((r) => r.id).join(' ')}</output>
      <output aria-label="current">{current ? `${current.id} likes ${current.likes}` : ''}</output>
      <button onClick={() => skip(1)}>Next</button>
      <button onClick={() => current && slideHandlers(current).onLike()}>Like</button>
    </>
  );
}

function Page() {
  const [params] = useSearchParams();
  return <Player profileId={Number(params.get('profile')) || null} />;
}

/** Stands in for the screen before the player. */
function Gate() {
  const [open, setOpen] = useState(false);
  return open ? <Page /> : <button onClick={() => setOpen(true)}>Open</button>;
}

function openPlayer(route: string, element = <Page />) {
  return renderWithProviders(
    <Routes>
      <Route path="/reels/:id" element={element} />
    </Routes>,
    { route }
  );
}

const reels = () => screen.getByLabelText('reels').textContent;
const current = () => screen.getByLabelText('current').textContent;

describe('reels opened from a profile', () => {
  beforeEach(() => {
    requests = [];
    server.use(
      http.get(`${env.VITE_API_URL}/reels/feed`, list([1, 2, 3], 1)),
      http.get(`${env.VITE_API_URL}/reels/mine`, list([91, 92, 93], ME)),
      http.get(`${env.VITE_API_URL}/users/${SARA}/reels`, list([51, 52, 53, 54, 55], SARA)),
      http.get(`${env.VITE_API_URL}/reels/:id`, ({ params }) =>
        HttpResponse.json({ data: wire(Number(params.id), SARA), type: 'SUCCESS' })
      )
    );
  });

  it('starts on the tapped reel and only ever plays that user', async () => {
    openPlayer(reelPath(52, SARA));
    await waitFor(() => expect(current()).toContain('52'));
    for (const id of ['53', '54', '55']) {
      await waitFor(() => expect(reels()).toContain(id));
      fireEvent.click(screen.getByText('Next'));
      expect(current()).toContain(id);
    }
    fireEvent.click(screen.getByText('Next'));
    expect(current()).toContain('55');
    expect(reels()).toBe('51 52 53 54 55');
    expect(requests.some((r) => r.includes('/reels/feed'))).toBe(false);
  });

  it('keeps the pages the profile grid had already loaded', async () => {
    const { store } = openPlayer(reelPath(54, SARA), <Gate />);
    for (const cursor of [undefined, '2']) {
      await act(async () => {
        await store.dispatch(reelsApi.endpoints.getUserReels.initiate({ userId: SARA, cursor }, { subscribe: true }));
      });
    }
    fireEvent.click(screen.getByText('Open'));
    await waitFor(() => expect(current()).toContain('54'));
    expect(reels()).toMatch(/^51 52 53 54/);
  });

  it('plays a reel from a page not loaded yet first, without repeating it', async () => {
    openPlayer(reelPath(53, SARA));
    await waitFor(() => expect(reels()).toMatch(/^53 51 52/));
    fireEvent.click(screen.getByText('Next'));
    await waitFor(() => expect(reels()).toContain('54'));
    expect(
      reels()
        ?.split(' ')
        .filter((id) => id === '53')
    ).toHaveLength(1);
  });

  it('uses My Videos for your own profile', async () => {
    const { store } = openPlayer(reelPath(92, ME), <Gate />);
    act(() => void store.dispatch(setCredentials({ accessToken: 'test-token', userId: ME })));
    fireEvent.click(screen.getByText('Open'));
    await waitFor(() => expect(current()).toContain('92'));
    await waitFor(() => expect(reels()).toBe('91 92 93'));
    expect(requests.some((r) => r.includes('/reels/feed') || r.includes('/users/'))).toBe(false);
  });

  it('keeps your own grid’s order past the tenth reel', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => 130 - i);
    // Like the server: honours per_page up to 20.
    server.use(
      http.get(`${env.VITE_API_URL}/reels/mine`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        const from = Number(params.get('cursor') ?? 0);
        const size = Math.min(20, Number(params.get('per_page')));
        const next = from + size < ids.length ? String(from + size) : null;
        const items = ids.slice(from, from + size).map((id) => wire(id, ME));
        return HttpResponse.json({
          data: { items, next_cursor: next, prev_cursor: null, has_more: next != null, per_page: size },
          type: 'SUCCESS',
        });
      })
    );
    const { store } = openPlayer(reelPath(116, ME), <Gate />);
    await act(async () => {
      store.dispatch(setCredentials({ accessToken: 'test-token', userId: ME }));
      await store.dispatch(
        reelsApi.endpoints.getReels.initiate({ tab: 'mine', perPage: PROFILE_REELS_PER_PAGE }, { subscribe: true })
      );
    });
    fireEvent.click(screen.getByText('Open'));
    await waitFor(() => expect(current()).toContain('116'));
    fireEvent.click(screen.getByText('Next'));
    expect(current()).toContain('115');
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(reels()).toMatch(/^130 129 .* 116 115 /);
  });

  it('shows a like straight away', async () => {
    openPlayer(reelPath(51, SARA));
    await waitFor(() => expect(current()).toBe('51 likes 1'));
    fireEvent.click(screen.getByText('Like'));
    await waitFor(() => expect(current()).not.toBe('51 likes 1'));
  });
});

describe('reels opened from the home feed', () => {
  const FEED = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  beforeEach(() => {
    requests = [];
    server.use(
      http.get(`${env.VITE_API_URL}/reels/feed`, list(FEED, 1)),
      http.get(`${env.VITE_API_URL}/reels/:id`, ({ params }) =>
        HttpResponse.json({ data: wire(Number(params.id), 1), type: 'SUCCESS' })
      )
    );
  });

  it('carries on from the opened reel, not from the top of the feed', async () => {
    openPlayer(reelPath(4));
    await waitFor(() => expect(current()).toContain('4 '));
    for (const id of ['5', '6', '7', '8', '9']) {
      await waitFor(() => expect(reels()).toContain(id));
      fireEvent.click(screen.getByText('Next'));
      expect(current()).toContain(`${id} `);
    }
    expect(reels()).toBe('4 5 6 7 8 9');
    expect(requests.some((r) => r.includes('/users/'))).toBe(false);
  });

  it('warms up the reels that follow the opened one, never the top of the feed', async () => {
    /** The reel playing and the two after it, as handed to the warm-up. */
    const warmed = () => {
      const [list, active] = prefetch.mock.lastCall as [Reel[], number];
      return (buildReelPrefetchQueue(list, active, 2) as Reel[]).map((r) => r.id);
    };
    prefetch.mockClear();
    openPlayer(reelPath(4));
    await waitFor(() => expect(warmed()).toEqual([4, 5, 6]));
    for (const next of [
      [5, 6, 7],
      [6, 7, 8],
      [7, 8, 9],
    ]) {
      fireEvent.click(screen.getByText('Next'));
      await waitFor(() => expect(warmed()).toEqual(next));
    }
    const everGiven = prefetch.mock.calls.flatMap(([list]) => (list as Reel[]).map((r) => r.id));
    expect(everGiven.filter((id) => id < 4)).toEqual([]);
  });

  it('never shows another reel before the opened one', async () => {
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.get(`${env.VITE_API_URL}/reels/feed`, list(FEED, 1)),
      http.get(`${env.VITE_API_URL}/reels/:id`, async ({ params }) => {
        await answered;
        return HttpResponse.json({ data: wire(Number(params.id), 1), type: 'SUCCESS' });
      })
    );
    openPlayer(reelPath(4));
    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(reels()).toBe('loading');
    answer();
    await waitFor(() => expect(reels()).toMatch(/^4 5/));
  });

  it('plays the feed when the opened reel is gone', async () => {
    server.use(
      http.get(`${env.VITE_API_URL}/reels/feed`, list(FEED, 1)),
      http.get(`${env.VITE_API_URL}/reels/:id`, () => HttpResponse.json({ message: 'Gone' }, { status: 404 }))
    );
    openPlayer(reelPath(77));
    await waitFor(() => expect(reels()).toMatch(/^1 2/));
  });
});
