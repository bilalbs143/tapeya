import { Route, Routes } from 'react-router-dom';
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { env } from '@/shared/config/env';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import AwardShowPage from '../pages/AwardShowPage';
import { AWARD_SLUG, awardShowWire, awardViewerWire, nomineeWire } from './handlers';

const base = env.VITE_API_URL;

function renderShow(slug = AWARD_SLUG) {
  return renderWithProviders(
    <Routes>
      <Route path="/awards/:slug" element={<AwardShowPage />} />
    </Routes>,
    { route: `/awards/${slug}` }
  );
}

function useViewer(overrides: Record<string, unknown>) {
  server.use(
    http.get(`${base}/awards/:slug/me`, () => HttpResponse.json({ data: awardViewerWire(overrides), type: 'SUCCESS' }))
  );
}

describe('AwardShowPage (lobby)', () => {
  it('renders known sections in order, skips unknown ones and scopes a sanitised theme', async () => {
    const { container } = renderShow();

    expect(await screen.findByRole('heading', { level: 1, name: 'Tapeya Fan Awards 2026' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Categories',
      'Voting Rules',
      'Sponsors',
    ]);
    expect(screen.queryByText('Future section')).not.toBeInTheDocument();
    expect(screen.getByText('One vote per category.')).toBeInTheDocument();

    const themed = container.querySelector<HTMLElement>('[style*="--award-primary"]');
    expect(themed?.style.getPropertyValue('--award-primary')).toBe('#d4a017');
    expect(themed?.getAttribute('style')).not.toMatch(/javascript|url\(/i);
    expect(container.querySelector('.bg-award-stage[data-surface="navy"]')).not.toBeNull();
    // The dates follow the hero here, so they are part of its poster.
    const dates = within(screen.getByRole('list', { name: 'Key Dates' })).getAllByRole('listitem');
    expect(dates).toHaveLength(3);
    expect(dates.map((d) => d.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(dates[2]).toHaveTextContent('WinnersComing Soon');

    expect(screen.getByRole('link', { name: /Tapeya Partner/ })).toHaveAttribute(
      'href',
      'https://partner.example.com/'
    );
  });

  it('gives the dates their own card when ops move them away from the hero', async () => {
    const { sections } = awardShowWire({}) as { sections: { type: string }[] };
    const timeline = sections.filter((s) => s.type === 'timeline');
    server.use(
      http.get(`${base}/awards/:slug`, () =>
        HttpResponse.json({
          data: awardShowWire({ sections: [...sections.filter((s) => s.type !== 'timeline'), ...timeline] }),
          type: 'SUCCESS',
        })
      )
    );
    renderShow();

    expect(await screen.findByRole('heading', { level: 2, name: 'Key Dates' })).toBeInTheDocument();
    expect(screen.getAllByRole('list', { name: 'Key Dates' })).toHaveLength(1);
  });

  it('lists categories as links with no voting on the lobby; Vote Now opens the first open category', async () => {
    renderShow();

    const batter = await screen.findByRole('link', { name: /^Batter of the Year(?!:)/ });
    expect(batter).toHaveAttribute('href', `/awards/${AWARD_SLUG}/c/12`);
    expect(within(batter).getByText('Vote Now')).toBeInTheDocument();
    const panel = screen.getByRole('link', { name: /Spirit of Cricket/ });
    expect(within(panel).getByText(/Panel Pick/)).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vote Now' })).toHaveAttribute('href', `/awards/${AWARD_SLUG}/c/12`);
    const ballot = await screen.findByRole('region', { name: 'Your Ballot' });
    expect(within(ballot).getByText('0 of 1 Voted')).toBeInTheDocument();
    // The row opens the next vote; the panel's category isn't on the ballot.
    expect(within(ballot).getByRole('link', { name: /1 Vote to Cast/ })).toHaveAttribute(
      'href',
      `/awards/${AWARD_SLUG}/c/12`
    );
  });

  it('shows the viewer pick on its card once voted', async () => {
    useViewer({ votes: { '12': 46 } });
    renderShow();

    const batter = await screen.findByRole('link', { name: /^Batter of the Year(?!:)/ });
    expect(await within(batter).findByText('Bilal Ahmed')).toBeInTheDocument();
    expect(within(batter).getByText('Voted')).toBeInTheDocument();
    const ballot = screen.getByRole('region', { name: 'Your Ballot' });
    expect(within(ballot).getByText('All Votes In')).toBeInTheDocument();
    expect(within(ballot).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View Categories' })).toBeInTheDocument();
  });

  it('shows the viewer reason once, and no progress, when they cannot vote', async () => {
    useViewer({ can_vote: false, reason: 'app_required', reason_message: 'Voting is available in the Tapeya app.' });
    renderShow();

    expect(await screen.findByText('Voting is available in the Tapeya app.')).toBeInTheDocument();
    expect(screen.getAllByText('Voting is available in the Tapeya app.')).toHaveLength(1);
    expect(screen.queryByText(/Voted$/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View Categories' })).toBeInTheDocument();
  });

  it('names the winner on a revealed category card', async () => {
    server.use(
      http.get(`${base}/awards/:slug`, () =>
        HttpResponse.json({
          data: awardShowWire({
            show: { status: 'announced', voting_open: false },
            categories: [
              {
                id: 12,
                title: 'Batter of the Year',
                description: null,
                decision_mode: 'fan_vote',
                revealed: true,
                nominees: [
                  nomineeWire(45, 'Ali Khan', { vote_count: 80, rank: 2, is_winner: false }),
                  nomineeWire(46, 'Bilal Ahmed', { vote_count: 1200, rank: 1, is_winner: true }),
                ],
                sponsors: [],
              },
            ],
          }),
          type: 'SUCCESS',
        })
      )
    );
    renderShow();

    const card = await screen.findByRole('link', { name: /^Batter of the Year(?!:)/ });
    expect(within(card).getByText('Bilal Ahmed')).toBeInTheDocument();
    expect(within(card).getByText(/Winner/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See Winners' })).toBeInTheDocument();
  });

  it('opens a share sheet for the show', async () => {
    renderShow();

    (await screen.findByRole('button', { name: 'Share Show' })).click();
    const sheet = await screen.findByRole('dialog', { name: 'Share This Show' });
    expect(
      within(sheet)
        .getByRole('link', { name: /WhatsApp/ })
        .getAttribute('href')
    ).toContain(encodeURIComponent(`/awards/${AWARD_SLUG}`));
    expect(within(sheet).getByRole('button', { name: /Copy Link/ })).toBeInTheDocument();
  });

  it('shows not found for an unknown slug', async () => {
    renderShow('missing-show');
    expect(await screen.findByText('Award Show Not Found')).toBeInTheDocument();
  });

  it('says so on the lobby when the ballot fails to load', async () => {
    server.use(http.get(`${env.VITE_API_URL}/awards/:slug/me`, () => HttpResponse.json({}, { status: 500 })));
    renderShow();
    expect(await screen.findByText("Couldn't Load Your Ballot")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeEnabled();
  });
});
