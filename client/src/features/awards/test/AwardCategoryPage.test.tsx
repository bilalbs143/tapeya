import { Route, Routes } from 'react-router-dom';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { env } from '@/shared/config/env';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import { awardsApi } from '../api/awardsApi';
import AwardCategoryPage from '../pages/AwardCategoryPage';
import { AWARD_SLUG, awardShowWire, awardViewerWire, nomineeWire } from './handlers';

const base = env.VITE_API_URL;

function renderCategory(path = `/awards/${AWARD_SLUG}/c/12`) {
  return renderWithProviders(
    <Routes>
      <Route path="/awards/:slug/c/:categoryId" element={<AwardCategoryPage />} />
      <Route path="/awards/:slug/c/:categoryId/n/:nomineeId" element={<AwardCategoryPage />} />
    </Routes>,
    { route: path }
  );
}

function fanCategory(id: number, title: string, nominees: unknown[], extra: Record<string, unknown> = {}) {
  return { id, title, description: null, decision_mode: 'fan_vote', revealed: false, nominees, sponsors: [], ...extra };
}

function useShow(categories: unknown[], show: Record<string, unknown> = {}) {
  server.use(
    http.get(`${base}/awards/:slug`, () =>
      HttpResponse.json({ data: awardShowWire({ categories, show }), type: 'SUCCESS' })
    )
  );
}

function useViewer(overrides: Record<string, unknown>) {
  server.use(
    http.get(`${base}/awards/:slug/me`, () => HttpResponse.json({ data: awardViewerWire(overrides), type: 'SUCCESS' }))
  );
}

async function confirmVote(user: ReturnType<typeof userEvent.setup>, nominee: string) {
  await user.click(await screen.findByRole('button', { name: `Vote for ${nominee}` }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(/You can't change your vote/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Lock In Vote' }));
}

describe('AwardCategoryPage', () => {
  it('spotlights one nominee at a time; the Vote button follows the spotlight', async () => {
    const user = userEvent.setup();
    renderCategory();

    expect(await screen.findByRole('heading', { level: 1, name: 'Batter of the Year' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Batter of the Year Nominees' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vote for Ali Khan' })).toBeEnabled();
    const lineup = screen.getByRole('group', { name: 'Line-Up' });
    expect(within(lineup).getByRole('button', { name: 'Ali Khan' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(lineup).getByRole('button', { name: 'Bilal Ahmed' }));
    expect(screen.getByRole('button', { name: 'Vote for Bilal Ahmed' })).toBeEnabled();
    expect(screen.getByText('2 of 2: Bilal Ahmed')).toBeInTheDocument();
    // Only one Vote button on the page, whatever the number of nominees.
    expect(screen.getAllByRole('button', { name: /^Vote for/ })).toHaveLength(1);
  });

  it('steps through nominees with the arrows, keeping the line-up and Vote button on the same player', async () => {
    const user = userEvent.setup();
    const names = ['Ali Khan', 'Bilal Ahmed', 'Hassan Ali'];
    useShow([
      fanCategory(
        12,
        'Batter of the Year',
        names.map((name, i) => nomineeWire(45 + i, name))
      ),
    ]);
    renderCategory();

    const expectActive = (name: string) => {
      expect(screen.getByRole('button', { name: `Vote for ${name}` })).toBeEnabled();
      expect(screen.getByRole('group', { name: new RegExp(`of 3: ${name}`), current: true })).toBeInTheDocument();
      const faces = within(screen.getByRole('group', { name: 'Line-Up' })).getAllByRole('button', { pressed: true });
      expect(faces.map((f) => f.getAttribute('aria-label'))).toEqual([name]);
    };

    const next = await screen.findByRole('button', { name: 'Next Nominee' });
    const previous = screen.getByRole('button', { name: 'Previous Nominee' });
    expect(previous).toHaveAttribute('aria-disabled', 'true');
    await user.click(previous);
    expectActive('Ali Khan');

    await user.click(next);
    expectActive('Bilal Ahmed');
    expect(previous).toHaveAttribute('aria-disabled', 'false');
    await user.click(next);
    expectActive('Hassan Ali');

    // The end: it stays put, keeps focus, and does not wrap round.
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await user.click(next);
    expectActive('Hassan Ali');
    expect(next).toHaveFocus();

    await user.click(previous);
    expectActive('Bilal Ahmed');
  });

  it('has no arrows for a single nominee', async () => {
    useShow([fanCategory(12, 'Batter of the Year', [nomineeWire(45, 'Ali Khan')])]);
    renderCategory();

    expect(await screen.findByRole('button', { name: 'Vote for Ali Khan' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nominee$/ })).not.toBeInTheDocument();
  });

  it('says so when the ballot fails to load, and offers a retry', async () => {
    const user = userEvent.setup();
    let failing = true;
    server.use(
      http.get(`${base}/awards/:slug/me`, () =>
        failing
          ? HttpResponse.json({ message: 'Server error' }, { status: 500 })
          : HttpResponse.json({ data: awardViewerWire(), type: 'SUCCESS' })
      )
    );
    renderCategory();

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your ballot");
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();

    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByRole('button', { name: 'Vote for Ali Khan' })).toBeEnabled();
  });

  it('asks the server again when voting is due to close', async () => {
    const closesAt = Date.now() + 400;
    server.use(
      http.get(`${base}/awards/:slug`, () => {
        const open = Date.now() < closesAt;
        const timeline = {
          voting_opens_at: null,
          voting_closes_at: new Date(closesAt).toISOString(),
          announced_at: null,
        };
        const show = { voting_open: open, timeline };
        return HttpResponse.json({ data: awardShowWire({ show }), type: 'SUCCESS' });
      })
    );
    renderCategory();

    expect(await screen.findByRole('button', { name: 'Vote for Ali Khan' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument(), {
      // 1s to settle plus up to 3s of jitter.
      timeout: 6000,
    });
  }, 10_000);

  it('opens on the nominee named in a deep link', async () => {
    renderCategory(`/awards/${AWARD_SLUG}/c/12/n/46`);
    expect(await screen.findByRole('button', { name: 'Vote for Bilal Ahmed' })).toBeInTheDocument();
  });

  it('confirms, votes and locks the category', async () => {
    const user = userEvent.setup();
    let posted: unknown = null;
    server.use(
      http.post(`${base}/awards/:slug/categories/:categoryId/vote`, async ({ request, params }) => {
        posted = { categoryId: params.categoryId, body: await request.json() };
        return HttpResponse.json({ data: { category_id: 12, nominee_id: 45 }, type: 'CREATED' }, { status: 201 });
      })
    );
    const { store } = renderCategory();

    await confirmVote(user, 'Ali Khan');

    const sheet = await screen.findByRole('dialog', { name: 'Vote Recorded' });
    expect(within(sheet).getByText('Ali Khan')).toBeInTheDocument();
    expect(posted).toEqual({ categoryId: '12', body: { nominee_id: 45 } });
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Your Vote').length).toBeGreaterThan(0);
    expect(awardsApi.endpoints.getAwardViewer.select(AWARD_SLUG)(store.getState()).data?.votes).toEqual({ '12': 45 });
  });

  it('does nothing when the confirm is cancelled', async () => {
    const user = userEvent.setup();
    renderCategory();

    await user.click(await screen.findByRole('button', { name: 'Vote for Ali Khan' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Vote for Ali Khan' })).toBeEnabled();
  });

  it('ignores a double tap: one confirm, one request', async () => {
    let posts = 0;
    server.use(
      http.post(`${base}/awards/:slug/categories/:categoryId/vote`, () => {
        posts += 1;
        return HttpResponse.json({ data: { category_id: 12, nominee_id: 45 }, type: 'CREATED' }, { status: 201 });
      })
    );
    renderCategory();

    const button = await screen.findByRole('button', { name: 'Vote for Ali Khan' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findAllByRole('dialog')).toHaveLength(1);

    const lockIn = within(screen.getByRole('dialog')).getByRole('button', { name: 'Lock In Vote' });
    fireEvent.click(lockIn);
    fireEvent.click(lockIn);
    expect(await screen.findByRole('dialog', { name: 'Vote Recorded' })).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('moves the hub progress on after a vote, without asking the server again', async () => {
    const { store } = renderCategory();
    await store.dispatch(awardsApi.endpoints.getAwardsHub.initiate());
    const ballot = () => awardsApi.endpoints.getAwardsHub.select()(store.getState()).data?.current[0]?.ballot;
    expect(ballot()).toEqual({ voted: 0, total: 1 });
    await screen.findByRole('button', { name: /^Vote for/ });

    await store.dispatch(
      awardsApi.endpoints.castAwardVote.initiate({ slug: AWARD_SLUG, categoryId: 12, nomineeId: 45 })
    );

    expect(ballot()).toEqual({ voted: 1, total: 1 });
  });

  it('on 409 AWARD_VOTE_USER_EXISTS marks the existing vote as yours', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${base}/awards/:slug/categories/:categoryId/vote`, () =>
        HttpResponse.json(
          {
            message: 'You have already voted in this category.',
            type: 'AWARD_VOTE_USER_EXISTS',
            reason: 'already_voted',
            data: { category_id: 12, nominee_id: 46 },
          },
          { status: 409 }
        )
      )
    );
    renderCategory();

    await confirmVote(user, 'Ali Khan');

    expect(await screen.findByText('Already Voted')).toBeInTheDocument();
    expect(await screen.findByText('Bilal Ahmed', { selector: '.truncate' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Vote Recorded' })).not.toBeInTheDocument();
  });

  it('on 422 shows friendly copy for the reason', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${base}/awards/:slug/categories/:categoryId/vote`, () =>
        HttpResponse.json(
          { message: 'Update the Tapeya app to vote.', type: 'AWARD_VOTE_NOT_ALLOWED', reason: 'device_id_required' },
          { status: 422 }
        )
      )
    );
    renderCategory();

    await confirmVote(user, 'Ali Khan');

    expect(await screen.findByText("Can't Vote")).toBeInTheDocument();
    expect(screen.getByText('Update the Tapeya app to vote.')).toBeInTheDocument();
  });

  it('shows the viewer reason and no Vote button when they cannot vote', async () => {
    useViewer({ can_vote: false, reason: 'app_required', reason_message: 'Voting is available in the Tapeya app.' });
    renderCategory();

    expect(await screen.findByText('Voting is available in the Tapeya app.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
  });

  it('opens on the viewer pick when they already voted', async () => {
    useViewer({ votes: { '12': 46 } });
    renderCategory();

    expect(await screen.findByRole('group', { name: '2 of 2: Bilal Ahmed', current: true })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
  });

  it('after a vote, Next Category opens the next open category', async () => {
    const user = userEvent.setup();
    useShow([
      fanCategory(12, 'Batter of the Year', [nomineeWire(45, 'Ali Khan'), nomineeWire(46, 'Bilal Ahmed')]),
      fanCategory(14, 'Bowler of the Year', [nomineeWire(47, 'Hassan Ali'), nomineeWire(48, 'Imran Shah')]),
    ]);
    renderCategory();

    await confirmVote(user, 'Ali Khan');
    const sheet = await screen.findByRole('dialog', { name: 'Vote Recorded' });
    expect(await within(sheet).findByText(/1 more category to go/)).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Next Category' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Bowler of the Year' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vote for Hassan Ali' })).toBeEnabled();
  });

  it('switches categories from the rail', async () => {
    const user = userEvent.setup();
    useShow([
      fanCategory(12, 'Batter of the Year', [nomineeWire(45, 'Ali Khan')]),
      fanCategory(14, 'Bowler of the Year', [nomineeWire(47, 'Hassan Ali')]),
    ]);
    renderCategory();

    const rail = await screen.findByRole('navigation', { name: 'Categories' });
    expect(within(rail).getByRole('link', { name: 'Batter of the Year' })).toHaveAttribute('aria-current', 'page');
    const bowler = within(rail).getByRole('link', { name: 'Bowler of the Year' });
    expect(bowler).toHaveAttribute('href', `/awards/${AWARD_SLUG}/c/14`);
    await user.click(bowler);
    expect(await screen.findByRole('button', { name: 'Vote for Hassan Ali' })).toBeInTheDocument();
  });

  it('shares a nominee link that opens on that player', async () => {
    const user = userEvent.setup();
    renderCategory();

    await user.click(await screen.findByRole('button', { name: 'Share Ali Khan' }));
    const sheet = await screen.findByRole('dialog', { name: 'Share Ali Khan' });
    const href =
      within(sheet)
        .getByRole('link', { name: /WhatsApp/ })
        .getAttribute('href') ?? '';
    expect(decodeURIComponent(href)).toContain('Vote for Ali Khan as Batter of the Year');
    expect(decodeURIComponent(href)).toContain(`/awards/${AWARD_SLUG}/c/12/n/45`);
  });

  it('shows the winner and ranked results once revealed', async () => {
    useShow(
      [
        fanCategory(
          12,
          'Batter of the Year',
          [
            nomineeWire(45, 'Ali Khan', { vote_count: 80, rank: 2, is_winner: false }),
            nomineeWire(46, 'Bilal Ahmed', { vote_count: 1200, rank: 1, is_winner: true }),
          ],
          { revealed: true }
        ),
      ],
      { status: 'announced', voting_open: false }
    );
    renderCategory();

    expect(await screen.findAllByText('Winner')).not.toHaveLength(0);
    expect(screen.getAllByText(`${(1200).toLocaleString()} votes · 94%`)).toHaveLength(2);
    expect(screen.getByText('80 votes · 6%')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Nominees/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
  });

  it('names joint winners together', async () => {
    useShow(
      [
        fanCategory(
          12,
          'Batter of the Year',
          [
            nomineeWire(45, 'Ali Khan', { vote_count: 50, rank: 1, is_winner: true }),
            nomineeWire(46, 'Bilal Ahmed', { vote_count: 50, rank: 1, is_winner: true }),
          ],
          { revealed: true }
        ),
      ],
      { status: 'announced', voting_open: false }
    );
    renderCategory();

    expect(await screen.findByText('Joint Winners')).toBeInTheDocument();
    expect(screen.getByText('Ali Khan and Bilal Ahmed')).toBeInTheDocument();
  });

  it("shows a player's role and city when the profile has them", async () => {
    useShow([
      fanCategory(12, 'Batter of the Year', [
        nomineeWire(45, 'Ali Khan', { playing_role: 'All Rounder', city: 'Lahore' }),
        nomineeWire(46, 'Bilal Ahmed'),
      ]),
    ]);
    renderCategory();

    const card = await screen.findByRole('group', { name: '1 of 2: Ali Khan' });
    expect(within(card).getByText('All Rounder')).toBeInTheDocument();
    expect(within(card).getByText('Lahore')).toBeInTheDocument();
  });

  it("tints the show's stage artwork behind the stage, unless the category has its own", async () => {
    const nominees = [nomineeWire(45, 'Asad Khan'), nomineeWire(46, 'Bilal Raza')];
    useShow(
      [
        fanCategory(12, 'Batter of the Year', nominees),
        fanCategory(13, 'Bowler of the Year', nominees, { stage_artwork_url: 'https://cdn.test/bowler.jpg' }),
      ],
      { stage_artwork_url: 'https://cdn.test/show.jpg' }
    );
    const artwork = () => document.querySelector('img.award-artwork')?.getAttribute('src');

    const { unmount } = renderCategory();
    await screen.findByRole('heading', { level: 1, name: 'Batter of the Year' });
    expect(artwork()).toBe('https://cdn.test/show.jpg');
    unmount();

    renderCategory(`/awards/${AWARD_SLUG}/c/13`);
    await screen.findByRole('heading', { level: 1, name: 'Bowler of the Year' });
    expect(artwork()).toBe('https://cdn.test/bowler.jpg');
  });

  it('draws no artwork layer when neither the show nor the category has one', async () => {
    renderCategory();
    await screen.findByRole('heading', { level: 1, name: 'Batter of the Year' });
    expect(document.querySelector('img.award-artwork')).toBeNull();
  });

  it('shows one spotlight layout with no view toggle or search', async () => {
    renderCategory();
    await screen.findByRole('heading', { level: 1, name: 'Batter of the Year' });
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('shows results without a ballot when revealed with no winner', async () => {
    useShow(
      [
        fanCategory(12, 'Batter of the Year', [nomineeWire(45, 'Ali Khan', { vote_count: 0, rank: null })], {
          revealed: true,
        }),
      ],
      { status: 'announced', voting_open: false }
    );
    renderCategory();

    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Nominees/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('has no Vote button on a curated category', async () => {
    renderCategory(`/awards/${AWARD_SLUG}/c/13`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Spirit of Cricket' })).toBeInTheDocument();
    expect(screen.getByText(/Panel Pick/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vote for/ })).not.toBeInTheDocument();
  });

  it('shows not found for an unknown category', async () => {
    renderCategory(`/awards/${AWARD_SLUG}/c/999`);
    expect(await screen.findByText('Category Not Found')).toBeInTheDocument();
  });
});
