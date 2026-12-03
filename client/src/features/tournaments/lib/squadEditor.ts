import { SQUAD_MIN_PLAYERS } from '../model/squadSchemas';

export type SquadEditorSaveState = 'saved' | 'saving' | 'error';

export function squadEditorFillPct(squadLength: number): number {
  return Math.min(100, Math.round((squadLength / SQUAD_MIN_PLAYERS) * 100));
}

export function squadEditorShortCount(squadLength: number): number {
  return Math.max(0, SQUAD_MIN_PLAYERS - squadLength);
}

/** ScreenBar subtitle for the selected team / tournament readiness. */
export function squadEditorSubtitle(opts: {
  emptySquad: boolean;
  teamName: string;
  tournamentName: string;
  readyCount: number;
  teamsCount: number;
}): string {
  if (opts.emptySquad) return `${opts.teamName} · No players yet`;
  return `${opts.tournamentName} · ${opts.readyCount} of ${opts.teamsCount} ready`;
}
