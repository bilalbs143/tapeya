import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { env } from '@/shared/config/env';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import AwardsHubPage from '../pages/AwardsHubPage';
import { awardHubWire } from './handlers';

describe('AwardsHubPage', () => {
  it('features the current show, then lists past shows', async () => {
    renderWithProviders(<AwardsHubPage />, { route: '/awards' });

    expect(await screen.findByText('Tapeya Fan Awards 2026')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Tapeya Fan Awards 2026',
      'Past Shows',
    ]);
    expect(screen.getByText('Voting Open')).toBeInTheDocument();
    expect(screen.getByText('2 Categories · 3 Nominees')).toBeInTheDocument();
    expect(screen.queryByText(/Voted$/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tapeya Fan Awards 2025/ })).toHaveTextContent(
      /2Categories4Nominees.*Announced/
    );
    expect(screen.getByRole('link', { name: 'Vote Now: Tapeya Fan Awards 2026' })).toHaveAttribute(
      'href',
      '/awards/fan-awards-2026'
    );
  });

  it('introduces the next show when only past shows are left', async () => {
    server.use(
      http.get(`${env.VITE_API_URL}/awards`, () =>
        HttpResponse.json({ data: { ...awardHubWire, current: [] }, type: 'SUCCESS' })
      )
    );
    renderWithProviders(<AwardsHubPage />, { route: '/awards' });

    expect(await screen.findByText('The Next Show Is on Its Way')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tapeya Fan Awards 2025/ })).toBeInTheDocument();
  });

  it('shows an empty state when there are no shows', async () => {
    server.use(
      http.get(`${env.VITE_API_URL}/awards`, () =>
        HttpResponse.json({ data: { current: [], past: [] }, type: 'SUCCESS' })
      )
    );
    renderWithProviders(<AwardsHubPage />, { route: '/awards' });

    expect(await screen.findByText('No Award Shows Yet')).toBeInTheDocument();
    expect(screen.getByText('How It Works')).toBeInTheDocument();
  });

  it('shows ballot progress and groups decided shows', async () => {
    const [open] = awardHubWire.current;
    server.use(
      http.get(`${env.VITE_API_URL}/awards`, () =>
        HttpResponse.json({
          data: {
            current: [
              { ...open, ballot: { voted: 1, total: 3 } },
              { ...open, slug: 'done', name: 'Finished Ballot', ballot: { voted: 2, total: 2 } },
              {
                ...open,
                slug: 'decided',
                name: 'Decided Show',
                status: 'announced',
                voting_open: false,
                ballot: null,
              },
            ],
            past: [],
          },
          type: 'SUCCESS',
        })
      )
    );
    renderWithProviders(<AwardsHubPage />, { route: '/awards' });

    expect(await screen.findByRole('link', { name: 'Continue Voting: Tapeya Fan Awards 2026' })).toBeInTheDocument();
    expect(screen.getByText('2 Categories · 3 Nominees · 1 of 3 Voted')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Finished Ballot/ })).toHaveTextContent('All Votes In');
    expect(screen.getByRole('heading', { name: 'Winners Announced' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Decided Show/ })).toBeInTheDocument();
  });

  it('still lists shows from an API without the hub extras', async () => {
    server.use(
      http.get(`${env.VITE_API_URL}/awards`, () =>
        HttpResponse.json({
          data: {
            current: awardHubWire.current.map(({ slug, name, status, voting_open, theme, timeline }) => ({
              slug,
              name,
              status,
              voting_open,
              theme,
              timeline,
            })),
            past: [],
          },
          type: 'SUCCESS',
        })
      )
    );
    renderWithProviders(<AwardsHubPage />, { route: '/awards' });

    expect(await screen.findByRole('link', { name: 'Vote Now: Tapeya Fan Awards 2026' })).toBeInTheDocument();
  });

  it('asks the server again when voting is due to close', async () => {
    const closesAt = Date.now() + 400;
    server.use(
      http.get(`${env.VITE_API_URL}/awards`, () => {
        const timeline = {
          voting_opens_at: null,
          voting_closes_at: new Date(closesAt).toISOString(),
          announced_at: null,
        };
        const card = { ...awardHubWire.current[0], voting_open: Date.now() < closesAt, timeline };
        return HttpResponse.json({ data: { current: [card], past: [] }, type: 'SUCCESS' });
      })
    );
    renderWithProviders(<AwardsHubPage />, { route: '/awards' });

    expect(await screen.findByText('Voting Open')).toBeInTheDocument();
    // 1s to settle plus up to 3s of jitter.
    expect(await screen.findByText('Voting Closed', {}, { timeout: 6000 })).toBeInTheDocument();
  }, 10_000);
});
