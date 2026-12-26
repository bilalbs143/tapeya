import { http, HttpResponse } from 'msw';

import { env } from '@/shared/config/env';

/** Wire fixtures shaped like `AwardShowPresenter` / `AwardController` (docs/FAN_AWARDS_IMPLEMENTATION_PLAN.md). */

export const AWARD_SLUG = 'fan-awards-2026';

const timeline = {
  voting_opens_at: '2026-12-01T09:00:00+05:00',
  voting_closes_at: '2026-12-20T21:00:00+05:00',
  announced_at: null,
};

export const awardHubWire = {
  current: [
    {
      slug: AWARD_SLUG,
      name: 'Tapeya Fan Awards 2026',
      cover_url: null,
      status: 'voting_open',
      voting_open: true,
      theme: { primary: '#d4a017' },
      timeline,
      categories_count: 2,
      nominees_count: 3,
      ballot: { voted: 0, total: 1 },
    },
  ],
  past: [
    {
      slug: 'fan-awards-2025',
      name: 'Tapeya Fan Awards 2025',
      cover_url: null,
      status: 'archived',
      voting_open: false,
      theme: {},
      timeline: { ...timeline, announced_at: '2025-12-28T20:00:00+05:00' },
      categories_count: 2,
      nominees_count: 4,
    },
  ],
};

export function nomineeWire(id: number, name: string, results: Partial<Record<string, unknown>> = {}) {
  return {
    id,
    display_name: name,
    avatar_url: null,
    playing_role: null,
    city: null,
    vote_count: null,
    rank: null,
    is_winner: null,
    ...results,
  };
}

export function awardShowWire(
  overrides: { show?: Record<string, unknown>; sections?: unknown[]; categories?: unknown[] } = {}
) {
  return {
    show: {
      id: 7,
      slug: AWARD_SLUG,
      name: 'Tapeya Fan Awards 2026',
      description: 'Pick the best of the tape-ball season.',
      cover_url: null,
      status: 'voting_open',
      theme: { primary: '#d4a017', text: 'not-a-colour' },
      timeline,
      voting_open: true,
      realtime_channel: null,
      ...overrides.show,
    },
    sections: overrides.sections ?? [
      { id: 'hero', type: 'hero', props: {} },
      { id: 'countdown', type: 'countdown_clock', props: { title: 'Future section' } },
      { id: 'timeline', type: 'timeline', props: {} },
      { id: 'categories', type: 'categories', props: {} },
      {
        id: 'rules',
        type: 'rich_text',
        props: { title: 'Voting Rules', body: 'One vote per category.\n\nVotes are final.' },
      },
      { id: 'sponsors', type: 'sponsors', props: {} },
    ],
    categories: overrides.categories ?? [
      {
        id: 12,
        title: 'Batter of the Year',
        description: 'Most runs, best strike rate.',
        decision_mode: 'fan_vote',
        revealed: false,
        nominees: [nomineeWire(45, 'Ali Khan'), nomineeWire(46, 'Bilal Ahmed')],
        sponsors: [{ id: 3, name: 'Bat Co', logo_url: null, url: 'https://batco.example.com' }],
      },
      {
        id: 13,
        title: 'Spirit of Cricket',
        description: null,
        decision_mode: 'curated',
        revealed: false,
        nominees: [nomineeWire(50, 'Usman Tariq')],
        sponsors: [],
      },
    ],
    sponsors: [{ id: 1, name: 'Tapeya Partner', logo_url: null, url: 'https://partner.example.com' }],
  };
}

export function awardViewerWire(overrides: Record<string, unknown> = {}) {
  return { can_vote: true, reason: null, reason_message: null, votes: {}, ...overrides };
}

const base = env.VITE_API_URL;

export const awardsHandlers = [
  http.get(`${base}/awards`, () => HttpResponse.json({ data: awardHubWire, type: 'SUCCESS' })),

  http.get(`${base}/awards/:slug`, ({ params }) => {
    if (params.slug !== AWARD_SLUG) {
      return HttpResponse.json({ message: 'Not found.', type: 'NOT_FOUND' }, { status: 404 });
    }
    return HttpResponse.json({ data: awardShowWire(), type: 'SUCCESS' });
  }),

  http.get(`${base}/awards/:slug/me`, () => HttpResponse.json({ data: awardViewerWire(), type: 'SUCCESS' })),

  http.post(`${base}/awards/:slug/categories/:categoryId/vote`, async ({ params, request }) => {
    const body = (await request.json()) as { nominee_id: number };
    return HttpResponse.json(
      {
        data: { category_id: Number(params.categoryId), nominee_id: body.nominee_id },
        message: 'Vote recorded.',
        type: 'CREATED',
      },
      { status: 201 }
    );
  }),
];
