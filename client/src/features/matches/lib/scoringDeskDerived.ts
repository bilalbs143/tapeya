import { ballTokenRuns } from '@/shared/lib/ballTokenRuns';

import { isChaseInnings } from './superOver';

/** Pure display derivations for the scoring desk — no React, no API. */

export type ScoringChaseView = {
  need: number;
  ballsLeft: number | null;
  target: number;
};

export type ScoringOverView = {
  overBalls: string[];
  overNum: number;
  legalBallsInOver: number;
  freeHitBall: number | null;
  overRuns: number | null;
};

/** Runs the batting side scored this over; the API's figure when sent, else read off the tokens. */
export function deliveriesRuns(deliveries: { token: string; runs?: number | undefined }[]): number {
  return deliveries.reduce((sum, d) => sum + (d.runs ?? ballTokenRuns(d.token)), 0);
}

export function deriveOverView(session: {
  deliveries: { token: string; runs?: number | undefined }[];
  overNumber: number;
  ballsInOver: number;
  freeHit: boolean;
}): ScoringOverView {
  const overBalls = session.deliveries.map((d) => d.token);
  // The API counts overs from 0.
  const overNum = session.overNumber + 1;
  const legalBallsInOver = session.ballsInOver;
  const freeHitBall = session.freeHit ? legalBallsInOver + 1 : null;
  const overRuns = overBalls.length > 0 ? deliveriesRuns(session.deliveries) : null;

  return { overBalls, overNum, legalBallsInOver, freeHitBall, overRuns };
}

export function deriveChaseView(session: {
  inningsNumber: number;
  runsToWin: number | null;
  target: number | null;
  ballsRemaining: number | null;
  /** Scores level and awaiting a decision: nothing left to chase. */
  tiePending?: boolean | undefined;
}): ScoringChaseView | null {
  if (session.tiePending) return null;
  if (isChaseInnings(session.inningsNumber) && session.runsToWin != null && session.target != null) {
    return {
      need: session.runsToWin,
      ballsLeft: session.ballsRemaining,
      target: session.target,
    };
  }
  return null;
}
