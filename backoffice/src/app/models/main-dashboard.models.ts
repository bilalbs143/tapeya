/** Platform home stats from GET v1/admin/dashboard-stats */

export interface MainDashboardStats {
  app_users_total: number;
  app_users_new_7d: number;
  users_by_active_platform: MainActivePlatformCount[];
  users_with_platform_total: number;
  user_growth_labels: string[];
  user_growth_counts: number[];
  user_growth_30d_dates: string[];
  user_growth_30d_counts: number[];
  recent_users: MainRecentUserRow[];

  live_streams_total: number;
  live_streams_on_air: number;
  live_streams_recent: MainLiveStreamRow[];

  highlights_total: number;
  highlights_published: number;
  highlights_recent: MainHighlightRow[];

  post_reports_open: number;
  user_reports_open: number;
  support_open: number;
}

export interface MainActivePlatformCount {
  platform: 'web' | 'ios' | 'android' | 'untracked';
  label: string;
  count: number;
}

export interface MainRecentUserRow {
  id: number;
  name: string | null;
  nickname: string | null;
  active_platform: string | null;
  created_at: string | null;
}

export interface MainLiveStreamRow {
  id: number;
  title: string | null;
  provider: string | null;
  status: string | null;
  updated_at: string | null;
}

export interface MainHighlightRow {
  id: number;
  title: string | null;
  views_count?: number;
  created_at: string | null;
}

export interface MainDashboardResponse {
  data: MainDashboardStats;
}
