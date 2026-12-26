import { describe, expect, it } from 'vitest';

import {
  awardCardCta,
  awardCountdown,
  awardCountdownParts,
  awardPhase,
  awardStageIsLight,
  awardStatusMeta,
  awardThemeStyle,
  nextVotingChangeAt,
  nomineeInitials,
  nomineeMeta,
  richTextParagraphs,
  safeExternalUrl,
  voteShare,
  winnerNames,
} from './awardDisplay';

const empty = { primary: null, secondary: null, background: null, text: null };

function vars(style: ReturnType<typeof awardThemeStyle>) {
  return style as Record<string, string>;
}

describe('awardStatusMeta', () => {
  it('trusts the server voting flag over the raw status', () => {
    const noDates = { votingOpensAt: null };
    const future = { votingOpensAt: new Date(Date.now() + 3_600_000).toISOString() };
    expect(
      awardStatusMeta({
        status: 'voting_open',
        votingOpen: true,
        timeline: noDates,
        resultsVisible: false,
      })?.label
    ).toBe('Voting Open');
    expect(
      awardStatusMeta({
        status: 'voting_open',
        votingOpen: false,
        timeline: future,
        resultsVisible: false,
      })?.label
    ).toBe('Coming Soon');
    expect(
      awardStatusMeta({
        status: 'voting_open',
        votingOpen: false,
        timeline: noDates,
        resultsVisible: false,
      })?.label
    ).toBe('Voting Closed');
    expect(
      awardStatusMeta({
        status: 'some_new_status',
        votingOpen: false,
        timeline: noDates,
        resultsVisible: false,
      })
    ).toBeNull();
  });
});

describe('awardThemeStyle', () => {
  it('sets only the colours ops chose, so stages fall back to app tokens', () => {
    expect(vars(awardThemeStyle(empty))).toEqual({});
    expect(vars(awardThemeStyle({ ...empty, primary: '#0f7b5f' }))).toEqual({ '--award-primary': '#0f7b5f' });
  });

  it('applies the ops text colour only on an ops background', () => {
    expect(vars(awardThemeStyle({ ...empty, text: '#ffffff' }))).toEqual({});
    expect(vars(awardThemeStyle({ ...empty, background: '#101820', text: '#ffcc00' }))).toEqual({
      '--award-stage': '#101820',
      '--award-title': '#ffcc00',
    });
  });
});

describe('awardStageIsLight', () => {
  it('treats the default and dark backgrounds as a navy stage', () => {
    expect(awardStageIsLight({ background: null })).toBe(false);
    expect(awardStageIsLight({ background: '#101820' })).toBe(false);
    expect(awardStageIsLight({ background: '#f5e6c8' })).toBe(true);
  });
});

describe('awardPhase / awardCountdown / awardCardCta', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const timeline = {
    votingOpensAt: '2026-12-10T12:00:00Z',
    votingClosesAt: '2026-12-20T18:30:00Z',
    announcedAt: null,
  };

  it('follows the server voting flag', () => {
    expect(awardPhase({ status: 'published', votingOpen: false, resultsVisible: false, timeline }, now)).toBe(0);
    expect(awardPhase({ status: 'voting_open', votingOpen: true, resultsVisible: false, timeline }, now)).toBe(1);
    expect(awardPhase({ status: 'voting_open', votingOpen: false, resultsVisible: false, timeline }, now)).toBe(2);
    expect(
      awardPhase(
        {
          status: 'voting_open',
          votingOpen: false,
          resultsVisible: false,
          timeline: { ...timeline, votingOpensAt: '2026-12-17T00:00:00Z' },
        },
        now
      )
    ).toBe(0);
    expect(awardPhase({ status: 'archived', votingOpen: false, resultsVisible: true, timeline }, now)).toBe(3);
  });

  it('counts down to the next voting moment only', () => {
    expect(awardCountdown({ status: 'voting_open', votingOpen: true, resultsVisible: false, timeline }, now)).toEqual({
      label: 'Voting Closes In',
      value: '4d 6h',
    });
    expect(awardCountdown({ status: 'announced', votingOpen: false, resultsVisible: true, timeline }, now)).toBeNull();
  });

  it('picks the card call to action from the phase', () => {
    expect(awardCardCta({ status: 'voting_open', votingOpen: true, resultsVisible: false, timeline })).toBe('Vote Now');
    expect(awardCardCta({ status: 'announced', votingOpen: false, resultsVisible: true, timeline })).toBe(
      'See Winners'
    );
    expect(awardCardCta({ status: 'published', votingOpen: false, resultsVisible: false, timeline })).toBe('View Show');
  });
});

describe('ceremony show, announced but nothing revealed yet', () => {
  const timeline = { votingOpensAt: null, votingClosesAt: null, announcedAt: '2026-12-20T12:00:00Z' };
  const show = { status: 'announced', votingOpen: false, resultsVisible: false, timeline };

  it('does not claim winners are out until the first reveal', () => {
    expect(awardPhase(show)).toBe(2);
    expect(awardCardCta(show)).toBe('View Show');
    expect(awardStatusMeta(show)?.label).toBe('Winners Soon');
    expect(awardCardCta({ ...show, resultsVisible: true })).toBe('See Winners');
    expect(awardStatusMeta({ ...show, resultsVisible: true })?.label).toBe('Winners Announced');
  });
});

describe('nextVotingChangeAt', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const opens = '2026-12-16T13:00:00Z';
  const closes = '2026-12-17T13:00:00Z';
  const show = (status: string, votingOpen: boolean, votingOpensAt: string | null, votingClosesAt: string | null) => ({
    status,
    votingOpen,
    resultsVisible: false,
    timeline: { votingOpensAt, votingClosesAt, announcedAt: null },
  });

  it('is the close while voting runs, the open before it, and nothing otherwise', () => {
    expect(nextVotingChangeAt(show('voting_open', true, opens, closes), now)).toBe(Date.parse(closes));
    expect(nextVotingChangeAt(show('voting_open', false, opens, closes), now)).toBe(Date.parse(opens));
    expect(nextVotingChangeAt(show('voting_open', true, null, null), now)).toBeNull();
    expect(nextVotingChangeAt(show('published', false, opens, closes), now)).toBeNull();
    expect(
      nextVotingChangeAt(show('voting_open', false, '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z'), now)
    ).toBeNull();
  });
});

describe('awardCountdownParts', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const show = (votingClosesAt: string) => ({
    status: 'voting_open',
    votingOpen: true,
    resultsVisible: false,
    timeline: { votingOpensAt: null, votingClosesAt, announcedAt: null },
  });

  it('splits the countdown into padded digits', () => {
    expect(awardCountdownParts(show('2026-12-20T13:30:00Z'), now)?.parts).toEqual([
      { value: '04', unit: 'Days' },
      { value: '01', unit: 'Hr' },
    ]);
    expect(awardCountdownParts(show('2026-12-16T12:09:00Z'), now)?.parts).toEqual([{ value: '09', unit: 'Min' }]);
    expect(awardCountdownParts(show('2026-12-16T11:00:00Z'), now)).toBeNull();
  });
});

describe('player copy', () => {
  it('joins what the profile has', () => {
    expect(nomineeMeta({ playingRole: 'All Rounder', city: 'Lahore' })).toBe('All Rounder · Lahore');
    expect(nomineeMeta({ playingRole: null, city: 'Lahore' })).toBe('Lahore');
    expect(nomineeMeta({ playingRole: null, city: null })).toBeNull();
  });

  it('shortens names and lists joint winners', () => {
    expect(nomineeInitials(' ali  khan jr')).toBe('AK');
    expect(winnerNames([{ displayName: 'Ali' }])).toBe('Ali');
    expect(winnerNames([{ displayName: 'Ali' }, { displayName: 'Bilal' }])).toBe('Ali and Bilal');
  });
});

describe('voteShare', () => {
  it('rounds to a whole percent and guards an empty category', () => {
    expect(voteShare(1200, 1280)).toBe(94);
    expect(voteShare(5, 0)).toBe(0);
    expect(voteShare(null, 10)).toBe(0);
  });
});

describe('safeExternalUrl', () => {
  it('only allows http(s)', () => {
    expect(safeExternalUrl('https://sponsor.example.com')).toBe('https://sponsor.example.com/');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('not a url')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe('richTextParagraphs', () => {
  it('splits on blank lines and ignores non-strings', () => {
    expect(richTextParagraphs('One\r\n\r\nTwo\nlines\n\n\n')).toEqual(['One', 'Two\nlines']);
    expect(richTextParagraphs(42)).toEqual([]);
  });
});
