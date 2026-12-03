export type ScorecardHubTournamentFilter = number | 'all';

export function scorecardHubShowsTournamentChips(tournamentCount: number): boolean {
  return tournamentCount > 1;
}
