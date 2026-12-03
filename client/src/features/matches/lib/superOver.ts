import type { XiPlayer } from '../model/scoringSession';

/** Super Over rules shared by the tie sheet, setup and pickers (docs/SUPER_OVER.md §3). */

export const SUPER_OVER_MIN_BALLS = 1;
export const SUPER_OVER_MAX_BALLS = 12;

/** "1 over", "½ over (3 balls)", "2 overs", "8 balls". */
export function superOverBallsLabel(balls: number): string {
  if (balls === 3) return '½ over (3 balls)';
  if (balls % 6 === 0) {
    const overs = balls / 6;
    return `${overs} over${overs === 1 ? '' : 's'}`;
  }
  return `${balls} ball${balls === 1 ? '' : 's'}`;
}

export function clampSuperOverBalls(balls: number): number {
  return Math.min(SUPER_OVER_MAX_BALLS, Math.max(SUPER_OVER_MIN_BALLS, Math.round(balls)));
}

/** Pill / header label for an innings: "1st Innings", "2nd Innings", "Super Over", "Super Over 2". */
export function inningsLabel(inningsNumber: number, superOverRound: number | null | undefined): string {
  if (superOverRound != null && superOverRound > 0) {
    return superOverRound > 1 ? `Super Over ${superOverRound}` : 'Super Over';
  }
  return inningsNumber >= 2 ? '2nd Innings' : '1st Innings';
}

/** Even innings chase the one before them: 2, and 4, 6… in Super Overs. */
export function isChaseInnings(inningsNumber: number): boolean {
  return inningsNumber % 2 === 0;
}

/**
 * Super Over picker filter: current XI only (when the server knows it), minus players the
 * previous round bans, minus `exclude` (the previous over's bowler at an over change).
 */
export function superOverEligible(
  players: XiPlayer[],
  rules: { xiIds: number[]; bannedIds: number[] },
  exclude: number | null = null
): XiPlayer[] {
  const xi = new Set(rules.xiIds);
  const banned = new Set(rules.bannedIds);
  return players.filter((p) => (xi.size === 0 || xi.has(p.id)) && !banned.has(p.id) && p.id !== exclude);
}

/** One side's score in a Super Over round (match-over hero, fan card). */
export type SuperOverScore = {
  side: 'home' | 'away';
  short: string;
  runs: number;
  wickets: number;
  superOverRound?: number | null | undefined;
};

export type SuperOverRoundSummary = {
  round: number;
  label: string;
  /** Batting order within the round. */
  sides: SuperOverScore[];
  /** `won` names `winnerSide`; `open` = a side never batted (e.g. stopped by Finish as Tie). */
  outcome: 'won' | 'tied' | 'open';
  winnerSide: 'home' | 'away' | null;
};

/** Group Super Over innings by round, in round order, with each round's outcome. */
export function superOverRounds(innings: SuperOverScore[]): SuperOverRoundSummary[] {
  const rounds = new Map<number, SuperOverScore[]>();
  for (const inn of innings) {
    if (!inn.superOverRound) continue;
    rounds.set(inn.superOverRound, [...(rounds.get(inn.superOverRound) ?? []), inn]);
  }
  return [...rounds.entries()]
    .sort(([a], [b]) => a - b)
    .map(([round, sides]) => {
      const [first, second] = sides;
      if (!first || !second) {
        return { round, label: inningsLabel(0, round), sides, outcome: 'open' as const, winnerSide: null };
      }
      if (first.runs === second.runs) {
        return { round, label: inningsLabel(0, round), sides, outcome: 'tied' as const, winnerSide: null };
      }
      return {
        round,
        label: inningsLabel(0, round),
        sides,
        outcome: 'won' as const,
        winnerSide: first.runs > second.runs ? first.side : second.side,
      };
    });
}

const SUPER_OVER_RESULT = /^Match tied \((.+ won the Super Over)\)$/;

/**
 * "Match tied (Lahore won the Super Over)" → eyebrow "Match Tied", headline "Lahore won the Super Over".
 * Null for any other result, which then shows as-is.
 */
export function splitSuperOverResult(summary: string | null | undefined): { eyebrow: string; headline: string } | null {
  const match = summary ? SUPER_OVER_RESULT.exec(summary.trim()) : null;
  return match?.[1] ? { eyebrow: 'Match Tied', headline: match[1] } : null;
}
