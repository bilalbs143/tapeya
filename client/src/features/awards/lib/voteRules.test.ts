import { describe, expect, it } from 'vitest';

import type { AwardViewer } from '../model/schemas';
import { ballotMessage, categoryBallot, nextOpenCategoryId, openCategoryIds, viewerVoteNotice } from './voteRules';

const fanVote = { id: 12, decisionMode: 'fan_vote', revealed: false };
const curated = { id: 13, decisionMode: 'curated', revealed: false };
const open = { votingOpen: true };
const closed = { votingOpen: false };

function viewer(overrides: Partial<AwardViewer> = {}): AwardViewer {
  return { canVote: true, reason: null, reasonMessage: null, votes: {}, ...overrides };
}

describe('categoryBallot', () => {
  it('shows vote buttons on fan_vote categories while voting is open and the viewer can vote', () => {
    expect(categoryBallot(fanVote, open, viewer())).toEqual({ kind: 'open' });
  });

  it('never shows vote controls on curated categories', () => {
    expect(categoryBallot(curated, open, viewer())).toEqual({ kind: 'hidden' });
  });

  it('hides vote buttons while voting is closed, before /me loads, or when the viewer cannot vote', () => {
    expect(categoryBallot(fanVote, closed, viewer())).toEqual({ kind: 'hidden' });
    expect(categoryBallot(fanVote, open, null)).toEqual({ kind: 'hidden' });
    expect(categoryBallot(fanVote, open, viewer({ canVote: false, reason: 'app_required' }))).toEqual({
      kind: 'hidden',
    });
    expect(categoryBallot({ ...fanVote, revealed: true }, open, viewer())).toEqual({ kind: 'hidden' });
  });

  it('marks the voted nominee, open or closed', () => {
    const voted = viewer({ votes: { '12': 45 } });
    expect(categoryBallot(fanVote, open, voted)).toEqual({ kind: 'voted', nomineeId: 45 });
    expect(categoryBallot(fanVote, closed, voted)).toEqual({ kind: 'voted', nomineeId: 45 });
    // A vote in another category doesn't lock this one.
    expect(categoryBallot({ ...fanVote, id: 99 }, open, voted)).toEqual({ kind: 'open' });
  });
});

describe('viewerVoteNotice', () => {
  it('returns the reason message only while voting is open and the viewer cannot vote', () => {
    const web = viewer({
      canVote: false,
      reason: 'app_required',
      reasonMessage: 'Voting is available in the Tapeya app.',
    });
    expect(viewerVoteNotice(open, web, true)).toBe('Voting is available in the Tapeya app.');
    expect(viewerVoteNotice(closed, web, true)).toBeNull();
    expect(viewerVoteNotice(open, web, false)).toBeNull();
    expect(viewerVoteNotice(open, viewer(), true)).toBeNull();
  });
});

describe('nextOpenCategoryId', () => {
  const fan = (id: number) => ({ id, decisionMode: 'fan_vote', revealed: false });
  const doc = {
    show: { votingOpen: true },
    categories: [fan(1), { ...fan(2), decisionMode: 'curated' }, fan(3), fan(4)],
  };
  const viewer = (votes: Record<string, number>) => ({ canVote: true, reason: null, reasonMessage: null, votes });

  it('lists open categories in page order', () => {
    expect(openCategoryIds(doc, viewer({ '3': 9 }))).toEqual([1, 4]);
  });

  it('picks the next open one after the current, wrapping, never the current', () => {
    expect(nextOpenCategoryId(doc, viewer({}))).toBe(1);
    expect(nextOpenCategoryId(doc, viewer({}), 3)).toBe(4);
    expect(nextOpenCategoryId(doc, viewer({}), 4)).toBe(1);
    expect(nextOpenCategoryId(doc, viewer({ '1': 9, '3': 9 }), 4)).toBeNull();
    expect(nextOpenCategoryId({ ...doc, show: { votingOpen: false } }, viewer({}))).toBeNull();
  });
});

describe('ballotMessage', () => {
  const fan = { decisionMode: 'fan_vote', revealed: false };
  const live = { status: 'voting_open', votingOpen: true };
  const closed = { status: 'voting_closed', votingOpen: false };

  it('says nothing once revealed, and names the panel on curated categories', () => {
    expect(ballotMessage({ ...fan, revealed: true }, live, { kind: 'open' }, null)).toBeNull();
    expect(ballotMessage({ decisionMode: 'curated', revealed: false }, live, { kind: 'hidden' }, 'App only.')).toBe(
      'The Tapeya panel picks this winner.'
    );
  });

  it("prefers the server's reason, then the ballot state", () => {
    expect(ballotMessage(fan, live, { kind: 'hidden' }, 'Voting is available in the Tapeya app.')).toBe(
      'Voting is available in the Tapeya app.'
    );
    // The footer covers these: the Vote button, or the viewer's pick.
    expect(ballotMessage(fan, live, { kind: 'open' }, null)).toBeNull();
    expect(ballotMessage(fan, live, { kind: 'voted', nomineeId: 1 }, null)).toBeNull();
  });

  it('covers the windows before and after voting', () => {
    expect(ballotMessage(fan, { status: 'published', votingOpen: false }, { kind: 'hidden' }, null)).toBe(
      'Voting opens soon.'
    );
    expect(ballotMessage(fan, closed, { kind: 'hidden' }, null)).toBe(
      'Voting has closed. The winner will be revealed soon.'
    );
    expect(ballotMessage(fan, closed, { kind: 'voted', nomineeId: 1 }, null)).toBe(
      'Your vote is in. The winner will be revealed soon.'
    );
  });
});
