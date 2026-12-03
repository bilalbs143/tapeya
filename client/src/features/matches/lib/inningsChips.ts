import type { ScorecardInningsWire } from '../model/scorecardSchemas';

/** Fixture sides, so innings chips can use the same short codes as the rest of the desk. */
export type InningsTeams = {
  homeTeamId?: number | null | undefined;
  awayTeamId?: number | null | undefined;
  homeShort?: string | null | undefined;
  awayShort?: string | null | undefined;
};

/** One innings as the Scorecard and Balls chip rows see it. */
export type InningsChipSource = {
  inningsNumber: number;
  /** Null for the main match; 1, 2… for Super Over rounds. */
  superOverRound: number | null;
  status: string;
  sideShort: string | null;
  sideName: string | null;
};

/** "Lahore Qalandars" → "L. Qalandars", "Babar Azam" → "B. Azam". */
export function abbreviateName(name: string | null | undefined): string | null {
  if (!name?.trim()) return null;
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0] ?? null;
  const first = parts[0]?.[0];
  const last = parts[parts.length - 1];
  return first && last ? `${first}. ${last}` : (last ?? null);
}

/** Which fixture side is batting, and its short code (the fixture's, else derived from the team name). */
export function inningsSide(
  inn: ScorecardInningsWire,
  teams: InningsTeams = {}
): { battingSide: 'home' | 'away' | null; sideShort: string | null } {
  const id = inn.batting_team_id ?? null;
  const battingSide =
    id != null && id === teams.homeTeamId ? 'home' : id != null && id === teams.awayTeamId ? 'away' : null;
  const fixtureShort = battingSide === 'home' ? teams.homeShort : battingSide === 'away' ? teams.awayShort : null;
  return { battingSide, sideShort: fixtureShort ?? abbreviateName(inn.batting_team?.name) };
}

/** "LAH · 1st", "KAR · 2nd", "KAR · SO", "KAR · SO 2" — short enough for every innings to fit the row. */
export function inningsChipLabel(inn: InningsChipSource): string {
  const side = inn.sideShort || inn.sideName || `Innings ${inn.inningsNumber}`;
  const short = side.length > 12 ? (side.split(' ')[0] ?? side) : side;
  const phase = inn.superOverRound
    ? `SO${inn.superOverRound > 1 ? ` ${inn.superOverRound}` : ''}`
    : inn.inningsNumber === 1
      ? '1st'
      : '2nd';
  return `${short} · ${phase}`;
}

function lastIndexWhere<T>(list: T[], test: (item: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (test(list[i] as T)) return i;
  }
  return -1;
}

/** Innings a tab opens on: the one being played, else the latest finished one, else the first. */
export function defaultInningsIndex(innings: InningsChipSource[]): number {
  const live = lastIndexWhere(innings, (inn) => inn.status === 'in_progress');
  if (live >= 0) return live;
  return Math.max(
    0,
    lastIndexWhere(innings, (inn) => inn.status === 'completed')
  );
}
