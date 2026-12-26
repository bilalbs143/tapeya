import type { AwardHubCard } from '../model/schemas';
import { type AwardPhase, awardPhase, ballotDone } from './awardDisplay';

type HubSection = { id: 'vote' | 'soon' | 'counting' | 'winners'; title: string; cards: AwardHubCard[] };

/** Soonest first; shows without a date go last, in the order ops gave them. */
function bySoonest(at: (card: AwardHubCard) => string | null) {
  const time = (card: AwardHubCard) => Date.parse(at(card) ?? '') || Number.MAX_SAFE_INTEGER;
  return (a: AwardHubCard, b: AwardHubCard) => time(a) - time(b);
}

/**
 * The hub's current shows, by what a fan can do with them. The poster goes to the open show that closes
 * soonest and still needs this viewer's vote; with nothing open, to the show ops put first.
 */
export function groupHubShows(
  current: AwardHubCard[],
  now = Date.now()
): { featured: AwardHubCard | null; sections: HubSection[] } {
  const inPhase = (phase: AwardPhase) => current.filter((card) => awardPhase(card, now) === phase);

  const open = inPhase(1)
    .sort(bySoonest((card) => card.timeline.votingClosesAt))
    .sort((a, b) => Number(ballotDone(a)) - Number(ballotDone(b)));
  const featured = open[0] ?? current[0] ?? null;

  const sections: HubSection[] = [
    { id: 'vote', title: 'Vote Now', cards: open },
    { id: 'soon', title: 'Coming Soon', cards: inPhase(0).sort(bySoonest((card) => card.timeline.votingOpensAt)) },
    { id: 'counting', title: 'Winners Soon', cards: inPhase(2) },
    {
      id: 'winners',
      title: 'Winners Announced',
      cards: inPhase(3).sort(
        (a, b) => (Date.parse(b.timeline.announcedAt ?? '') || 0) - (Date.parse(a.timeline.announcedAt ?? '') || 0)
      ),
    },
  ];
  return {
    featured,
    sections: sections
      .map((section) => ({ ...section, cards: section.cards.filter((card) => card !== featured) }))
      .filter((section) => section.cards.length > 0)
      // Nothing left for this viewer to vote in.
      .map((section) =>
        section.id === 'vote' && section.cards.every(ballotDone) ? { ...section, title: 'Voting Open' } : section
      ),
  };
}

/** The one show still running (winners not out yet), or null when there are none or several to choose from. */
export function onlyActiveShow(current: AwardHubCard[], now = Date.now()): AwardHubCard | null {
  const active = current.filter((card) => awardPhase(card, now) < 3);
  return active.length === 1 ? (active[0] ?? null) : null;
}
