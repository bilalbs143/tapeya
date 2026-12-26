import type { AwardCategory, AwardShow, AwardViewer } from '../model/schemas';

/**
 * How a category's ballot renders for this viewer (design §5 `categories`, §7):
 * - `hidden` — no vote controls (curated, voting not open, revealed, viewer can't vote / not loaded)
 * - `open` — a Vote button per nominee
 * - `voted` — "Your Vote" on `nomineeId`; no other Vote buttons
 */
export type CategoryBallot = { kind: 'hidden' } | { kind: 'open' } | { kind: 'voted'; nomineeId: number };

export function isFanVoteCategory(category: Pick<AwardCategory, 'decisionMode'>): boolean {
  return category.decisionMode === 'fan_vote';
}

/** How the winner is picked, in the same words on every screen. */
export function decisionLabel(category: Pick<AwardCategory, 'decisionMode'>): string {
  return isFanVoteCategory(category) ? 'Fan Vote' : 'Panel Pick';
}

export function categoryBallot(
  category: Pick<AwardCategory, 'id' | 'decisionMode' | 'revealed'>,
  show: Pick<AwardShow, 'votingOpen'>,
  viewer: AwardViewer | null | undefined
): CategoryBallot {
  if (!isFanVoteCategory(category) || !viewer) return { kind: 'hidden' };

  const voted = viewer.votes[String(category.id)];
  if (voted != null) return { kind: 'voted', nomineeId: voted };

  return show.votingOpen && !category.revealed && viewer.canVote ? { kind: 'open' } : { kind: 'hidden' };
}

/** Show the viewer's `reason_message` once, above the categories — only while voting is open. */
export function viewerVoteNotice(
  show: Pick<AwardShow, 'votingOpen'>,
  viewer: AwardViewer | null | undefined,
  hasFanVoteCategory: boolean
): string | null {
  if (!show.votingOpen || !viewer || viewer.canVote || !hasFanVoteCategory) return null;
  // `voting_closed` while the document says open = stale cache; the next refetch settles it.
  if (viewer.reason === 'voting_closed') return null;
  return viewer.reasonMessage?.trim() || null;
}

type BallotDoc = {
  show: Pick<AwardShow, 'votingOpen'>;
  categories: Pick<AwardCategory, 'id' | 'decisionMode' | 'revealed'>[];
};

/** Categories still waiting for this viewer's vote, in page order. */
export function openCategoryIds(doc: BallotDoc, viewer: AwardViewer | null | undefined): number[] {
  return doc.categories.filter((c) => categoryBallot(c, doc.show, viewer).kind === 'open').map((c) => c.id);
}

/** The next open category after `currentId` in page order (wrapping), excluding the current one. */
export function nextOpenCategoryId(
  doc: BallotDoc,
  viewer: AwardViewer | null | undefined,
  currentId?: number
): number | null {
  const open = openCategoryIds(doc, viewer).filter((id) => id !== currentId);
  if (open.length === 0) return null;
  const order = doc.categories.map((c) => c.id);
  const from = currentId == null ? -1 : order.indexOf(currentId);
  return open.find((id) => order.indexOf(id) > from) ?? open[0] ?? null;
}

/**
 * One line under the ballot: why the viewer can't vote (server copy), or where the category stands.
 * `notice` is {@link viewerVoteNotice}; null when there is nothing to say.
 */
export function ballotMessage(
  category: Pick<AwardCategory, 'decisionMode' | 'revealed'>,
  show: Pick<AwardShow, 'status' | 'votingOpen'>,
  ballot: CategoryBallot,
  notice: string | null
): string | null {
  if (category.revealed) return null;
  if (!isFanVoteCategory(category)) return 'The Tapeya panel picks this winner.';
  if (notice) return notice;
  // While voting runs, the footer already says it: the Vote button, or your pick.
  if (ballot.kind === 'open' || show.votingOpen) return null;
  if (show.status === 'published') return 'Voting opens soon.';
  return ballot.kind === 'voted'
    ? 'Your vote is in. The winner will be revealed soon.'
    : 'Voting has closed. The winner will be revealed soon.';
}
