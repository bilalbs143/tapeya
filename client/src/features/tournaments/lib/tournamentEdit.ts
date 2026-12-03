import type { UpdateTournamentInput } from '../model/schemas';

export type TournamentEditDraft = {
  name: string;
  shortName: string;
  venueName: string;
  startDate: string;
  endDate: string;
  prize: string;
  numberOfTeams: number;
  groupCount: number;
  defaultOvers: number;
  defaultPlayersPerSide: number;
};

/** Only the fields the organizer changed — keeps PATCH small and avoids tripping locked fields (groups). */
export function tournamentEditDiff(before: TournamentEditDraft, after: TournamentEditDraft): UpdateTournamentInput {
  const diff: UpdateTournamentInput = {};
  if (after.name.trim() !== before.name.trim()) diff.name = after.name.trim();
  if (after.shortName.trim() !== before.shortName.trim()) diff.shortName = after.shortName.trim();
  if (after.venueName.trim() !== before.venueName.trim()) diff.venueName = after.venueName.trim();
  if (after.startDate !== before.startDate) diff.startDate = after.startDate;
  if (after.endDate !== before.endDate) diff.endDate = after.endDate;
  if (after.prize.trim() !== before.prize.trim()) diff.prize = after.prize.trim() || null;
  if (after.numberOfTeams !== before.numberOfTeams) diff.numberOfTeams = after.numberOfTeams;
  if (after.groupCount !== before.groupCount) diff.groupCount = after.groupCount;
  if (after.defaultOvers !== before.defaultOvers) diff.defaultOvers = after.defaultOvers;
  if (after.defaultPlayersPerSide !== before.defaultPlayersPerSide) {
    diff.defaultPlayersPerSide = after.defaultPlayersPerSide;
  }
  return diff;
}
