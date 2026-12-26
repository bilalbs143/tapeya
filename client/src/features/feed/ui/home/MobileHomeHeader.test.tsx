import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { env } from '@/shared/config/env';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import { MobileHomeHeader } from './MobileHomeHeader';

const show = (slug: string, status: string) => ({
  slug,
  name: slug,
  cover_url: null,
  status,
  voting_open: status === 'voting_open',
  results_visible: status === 'announced',
  theme: null,
  timeline: { voting_opens_at: null, voting_closes_at: null, announced_at: null },
  categories_count: 1,
  nominees_count: 2,
  ballot: null,
});

/** Serves the hub, renders Home's header, and resolves once the reply has been read. */
async function renderWithShows(reply: () => Response) {
  let asked = 0;
  server.use(
    http.get(`${env.VITE_API_URL}/awards`, () => {
      asked += 1;
      return reply();
    })
  );
  const view = renderWithProviders(<MobileHomeHeader />);
  await waitFor(() => expect(asked).toBe(1));
  await waitFor(() => {
    const queries = Object.values((view.store.getState() as { api: { queries: object } }).api.queries);
    expect(queries.every((q: { status: string }) => q.status !== 'pending')).toBe(true);
  });
}

const hub = (...current: ReturnType<typeof show>[]) =>
  HttpResponse.json({ data: { current, past: [show('last-year', 'archived')] }, type: 'SUCCESS' });

const awardsLink = () => screen.getByRole('link', { name: 'Fan Awards' });

describe('MobileHomeHeader Fan Awards link', () => {
  it('opens the show directly when it is the only active one, whatever has finished', async () => {
    await renderWithShows(() => hub(show('open-show', 'voting_open'), show('decided', 'announced')));
    await waitFor(() => expect(awardsLink()).toHaveAttribute('href', '/awards/open-show'));
  });

  it('opens the awards page when several are active', async () => {
    await renderWithShows(() => hub(show('open-show', 'voting_open'), show('next-show', 'published')));
    expect(awardsLink()).toHaveAttribute('href', '/awards');
  });

  it('opens the awards page when none is active', async () => {
    await renderWithShows(() => hub(show('decided', 'announced')));
    expect(awardsLink()).toHaveAttribute('href', '/awards');
  });

  it('opens the awards page when the shows could not be loaded', async () => {
    await renderWithShows(() => HttpResponse.json({ message: 'Down' }, { status: 500 }));
    expect(awardsLink()).toHaveAttribute('href', '/awards');
  });
});
