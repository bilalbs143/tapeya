import { describe, expect, it } from 'vitest';

import { awardShowWire, nomineeWire } from '../test/handlers';
import { awardShowDocumentSchema, awardViewerSchema } from './schemas';

describe('awardShowDocumentSchema', () => {
  it('maps the wire to the domain shape', () => {
    const doc = awardShowDocumentSchema.parse(awardShowWire());
    expect(doc.show).toMatchObject({ id: 7, votingOpen: true, realtimeChannel: null, coverUrl: null });
    expect(doc.show.timeline.votingOpensAt).toBe('2026-12-01T09:00:00+05:00');
    expect(doc.categories[0]).toMatchObject({ id: 12, decisionMode: 'fan_vote', revealed: false });
    expect(doc.categories[0]?.nominees[0]).toMatchObject({ displayName: 'Ali Khan', voteCount: null, isWinner: false });
  });

  it('drops bad cosmetic values instead of failing the whole show', () => {
    const wire = awardShowWire({
      show: { theme: ['junk'], timeline: 'soon', description: 42, voting_open: 'yes' },
      categories: [
        {
          id: 12,
          title: 'Batter of the Year',
          decision_mode: 'fan_vote',
          revealed: true,
          nominees: [nomineeWire(45, '  ', { is_winner: 'yes', rank: '1' })],
          sponsors: [{ id: 'x' }],
        },
      ],
    });
    const doc = awardShowDocumentSchema.parse({ ...wire, sponsors: null });

    expect(doc.show).toMatchObject({ description: null, votingOpen: false });
    expect(doc.show.theme).toEqual({ primary: null, secondary: null, background: null, text: null });
    expect(doc.show.timeline).toEqual({ votingOpensAt: null, votingClosesAt: null, announcedAt: null });
    expect(doc.categories[0]?.nominees[0]).toMatchObject({ displayName: 'Player', isWinner: false, rank: null });
    expect(doc.categories[0]?.sponsors).toEqual([]);
    expect(doc.sponsors).toEqual([]);
  });

  it('still fails loudly when identity fields are missing', () => {
    expect(() => awardShowDocumentSchema.parse(awardShowWire({ show: { slug: null } }))).toThrow();
  });
});

describe('awardViewerSchema', () => {
  it('reads votes keyed by category id and tolerates an empty JSON array', () => {
    expect(awardViewerSchema.parse({ can_vote: true, votes: { '12': 45 } })).toEqual({
      canVote: true,
      reason: null,
      reasonMessage: null,
      votes: { '12': 45 },
    });
    expect(awardViewerSchema.parse({ can_vote: false, reason: 'app_required', votes: [] }).votes).toEqual({});
  });
});
