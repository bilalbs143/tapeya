import { describe, expect, it } from 'vitest';

import type { AwardHubCard } from '../model/schemas';
import { awardClock, NO_AWARD_THEME } from './awardDisplay';
import { groupHubShows, onlyActiveShow } from './hubGroups';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const inHours = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

function card(slug: string, extra: Partial<AwardHubCard> = {}, timeline: Partial<AwardHubCard['timeline']> = {}) {
  return {
    slug,
    name: slug,
    coverUrl: null,
    status: 'voting_open',
    votingOpen: (extra.status ?? 'voting_open') === 'voting_open',
    resultsVisible: extra.status === 'announced',
    theme: NO_AWARD_THEME,
    timeline: { votingOpensAt: null, votingClosesAt: null, announcedAt: null, ...timeline },
    categoriesCount: 1,
    nomineesCount: 2,
    ballot: null,
    ...extra,
  } satisfies AwardHubCard;
}

const summary = (current: AwardHubCard[]) => {
  const { featured, sections } = groupHubShows(current, NOW);
  return { featured: featured?.slug, sections: sections.map((s) => [s.title, ...s.cards.map((c) => c.slug)]) };
};

describe('groupHubShows', () => {
  it('features the open show closing soonest that still needs a vote, then groups the rest', () => {
    const shows = [
      card('winners-old', { status: 'announced' }, { announcedAt: inHours(-90) }),
      card('open-undated'),
      card('open-late', {}, { votingClosesAt: inHours(90) }),
      card('open-voted', { ballot: { voted: 2, total: 2 } }, { votingClosesAt: inHours(2) }),
      card('open-soon', { ballot: { voted: 1, total: 2 } }, { votingClosesAt: inHours(9) }),
      card('counting', { status: 'voting_closed' }),
      card('soon', { status: 'published' }),
      card('winners-new', { status: 'announced' }, { announcedAt: inHours(-9) }),
    ];
    expect(summary(shows)).toEqual({
      featured: 'open-soon',
      sections: [
        ['Vote Now', 'open-late', 'open-undated', 'open-voted'],
        ['Coming Soon', 'soon'],
        ['Winners Soon', 'counting'],
        ['Winners Announced', 'winners-new', 'winners-old'],
      ],
    });
  });

  it('stops asking for votes once every remaining ballot is full', () => {
    const done = { ballot: { voted: 2, total: 2 } };
    expect(summary([card('a'), card('b', done)]).sections).toEqual([['Voting Open', 'b']]);
  });

  it('features the show ops put first when nothing is open', () => {
    expect(summary([card('decided', { status: 'announced' }), card('soon', { status: 'published' })])).toEqual({
      featured: 'decided',
      sections: [['Coming Soon', 'soon']],
    });
    expect(summary([])).toEqual({ featured: undefined, sections: [] });
  });
});

describe('onlyActiveShow', () => {
  const decided = card('decided', { status: 'announced', resultsVisible: true });
  const pick = (...current: Parameters<typeof onlyActiveShow>[0]) => onlyActiveShow(current, NOW)?.slug ?? null;

  it('is the single show without winners yet, at any stage before that', () => {
    expect(pick(card('open'), decided)).toBe('open');
    expect(pick(card('soon', { status: 'published', votingOpen: false }))).toBe('soon');
    expect(pick(card('counting', { status: 'voting_closed', votingOpen: false }), decided)).toBe('counting');
    // A ceremony show is announced before its first winner is out.
    expect(pick(card('ceremony', { status: 'announced', votingOpen: false, resultsVisible: false }))).toBe('ceremony');
  });

  it('is nothing when there are none or several', () => {
    expect(pick()).toBeNull();
    expect(pick(decided)).toBeNull();
    expect(pick(card('a'), card('b'))).toBeNull();
  });
});

describe('awardClock', () => {
  it('counts down to the next moment, urgent on the last day, then says when it was decided', () => {
    const closing = (hours: number) => awardClock(card('a', {}, { votingClosesAt: inHours(hours) }), NOW);
    expect(closing(24 * 15 + 3)).toEqual({ label: 'Closes In', value: '15d 3h', urgent: false });
    expect(closing(5)).toEqual({ label: 'Closes In', value: '5h 0m', urgent: true });
    expect(awardClock(card('a', { status: 'published' }, { votingOpensAt: inHours(20) }), NOW)).toEqual({
      label: 'Opens In',
      value: '20h 0m',
      urgent: false,
    });
    expect(awardClock(card('a', { status: 'voting_closed' }), NOW)?.value).toBe('Soon');
    expect(awardClock(card('a', { status: 'announced' }, { announcedAt: inHours(-48) }), NOW)).toMatchObject({
      label: 'Announced',
      value: expect.stringContaining('24') as string,
    });
    const longAgo = card('a', { status: 'archived', resultsVisible: true }, { announcedAt: '2024-06-15T12:00:00Z' });
    expect(awardClock(longAgo, NOW)?.value).toContain('2024');
    expect(awardClock(card('a'), NOW)).toBeNull();
  });
});
