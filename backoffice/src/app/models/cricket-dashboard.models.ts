/** Cricket dashboard stats returned by GET v1/admin/cricket/dashboard-stats */

export interface CricketDashboardStats {
  tournaments_total: number;
  tournaments_active: number;
  matches_total: number;
  matches_completed: number;
  teams_total: number;

  phase_counts: {
    upcoming: number;
    live: number;
    completed: number;
  };

  match_status_counts: {
    scheduled: number;
    toss_done: number;
    in_progress: number;
    completed: number;
    cancelled: number;
  };

  tournaments_by_type: TournamentTypeCount[];

  top_teams_by_wins: TopTeamRow[];

  match_activity_dates: string[];
  match_activity_counts: number[];

  tournaments_monthly_labels: string[];
  tournaments_monthly_counts: number[];

  quick_matches_total: number;
  quick_matches_live: number;
  quick_matches_completed_7d: number;
  quick_matches_activity_dates?: string[];
  quick_matches_activity_counts?: number[];
  recent_quick_matches: QuickMatchRow[];

  live_matches: LiveMatchRow[];
  recent_matches: RecentMatchRow[];
  recent_tournaments: RecentTournamentRow[];
}

export interface TournamentTypeCount {
  type: string;
  label: string;
  count: number;
}

export interface TopTeamRow {
  team_id: number;
  name: string;
  logo: string | null;
  wins: number;
}

export interface LiveMatchRow {
  id: number;
  tournament_name: string | null;
  home_team: string | null;
  away_team: string | null;
  home_logo: string | null;
  away_logo: string | null;
  match_date: string | null;
  overs: number | null;
}

export interface RecentMatchRow {
  id: number;
  tournament_name: string | null;
  home_team: string | null;
  away_team: string | null;
  winner: string | null;
  win_by_runs: number | null;
  win_by_wickets: number | null;
  is_no_result: boolean;
  match_date: string | null;
  overs: number | null;
}

export interface QuickMatchRow {
  id: number;
  home_team: string | null;
  away_team: string | null;
  status: string | null;
  match_date: string | null;
}

export interface RecentTournamentRow {
  id: number;
  tournament_name: string | null;
  type_label: string | null;
  organizer_name: string | null;
  status: string | null;
  status_label: string | null;
  created_at: string | null;
}

export interface CricketDashboardResponse {
  data: CricketDashboardStats;
}
