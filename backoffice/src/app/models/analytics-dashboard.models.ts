/** Stats from GET v1/admin/analytics-dashboard-stats */

export interface AnalyticsDashboardStats {
  /** When the API assembled this payload (ISO). */
  generated_at: string;
  cloudflare: AnalyticsCloudflareStats;
  google_analytics: AnalyticsGoogleAnalyticsStats;
  youtube_quota: AnalyticsYoutubeQuota;
}

// ── Cloudflare (zone traffic, last 24h vs the 24h before) ─────────────────

export interface AnalyticsCloudflareStats {
  configured: boolean;
  requests_24h: number | null;
  cached_requests_24h: number | null;
  bandwidth_bytes_24h: number | null;
  cached_bytes_24h: number | null;
  cache_hit_percent: number | null;
  threats_24h: number | null;
  previous: { requests: number; bandwidth_bytes: number; threats: number } | null;
  /** 24 hourly slots, oldest first; `hours` are UTC ISO timestamps. */
  hourly: { hours: string[]; requests: number[]; cached: number[]; bytes: number[] };
  /** ISO-3166 alpha-2 codes, largest first. */
  countries: { code: string; requests: number }[];
  status: { success: number; redirect: number; client_error: number; server_error: number } | null;
}

// ── Google Analytics 4 (Firebase apps + tapeya.com) ───────────────────────

/** Totals for one period. Durations are seconds. */
export interface AnalyticsGaPeriodMetrics {
  active_users: number | null;
  new_users: number | null;
  sessions: number | null;
  engaged_sessions: number | null;
  avg_session_duration_sec: number | null;
  screen_page_views: number | null;
}

/** 1/7/28-day active users as of yesterday (last complete day). */
export interface AnalyticsGaActives {
  dau: number | null;
  wau: number | null;
  mau: number | null;
}

export interface AnalyticsGaAudienceBlock extends AnalyticsGaActives {
  current: AnalyticsGaPeriodMetrics;
  previous: AnalyticsGaPeriodMetrics;
}

export interface AnalyticsGaWebAudienceBlock extends AnalyticsGaAudienceBlock {
  host: string;
  stream_id: string | null;
}

export interface AnalyticsGaPlatformRow {
  platform: 'ios' | 'android' | 'web' | string;
  label: string;
  active_users_7d: number;
  new_users_7d: number;
  sessions_7d: number;
  previous_active_users_7d: number;
}

export interface AnalyticsGaCountryRow {
  name: string;
  code: string | null;
  active_users: number;
}

export interface AnalyticsGaPathRow {
  label: string;
  path: string;
  views: number;
}

export interface AnalyticsGaRealtimeStats {
  active_users: number | null;
  event_count: number | null;
  screen_page_views: number | null;
  apps_active_users: number | null;
  web_active_users: number | null;
  by_platform: { platform: string; label: string; active_users: number }[];
  /** 30 values, oldest minute first; the last entry is the current minute. */
  per_minute: number[];
  countries: AnalyticsGaCountryRow[];
  screens: { label: string; path: string; active_users: number }[];
}

export interface AnalyticsGoogleAnalyticsStats {
  configured: boolean;
  property_id: string | null;
  /** "This week" = 7 complete days ending yesterday, vs the 7 days before. */
  period: {
    days: number;
    current_start: string;
    current_end: string;
    previous_start: string;
    previous_end: string;
  };
  /** All platforms, unique people. */
  overview: { current: AnalyticsGaPeriodMetrics; previous: AnalyticsGaPeriodMetrics; actives: AnalyticsGaActives };
  apps: AnalyticsGaAudienceBlock;
  web: AnalyticsGaWebAudienceBlock;
  platforms: AnalyticsGaPlatformRow[];
  /** 30 complete days, oldest first. */
  daily: { dates: string[]; ios: number[]; android: number[]; web: number[]; new_users: number[] };
  countries: AnalyticsGaCountryRow[];
  /** Rows Sun..Sat, columns hour 0..23 (GA property time zone); empty when unavailable. */
  heatmap: { days: string[]; matrix: number[][] };
  top_screens: AnalyticsGaPathRow[];
  top_pages: AnalyticsGaPathRow[];
  channels: { name: string; sessions: number }[];
  app_versions: { version: string; active_users: number; latest: boolean }[];
  new_vs_returning: { new: number | null; returning: number | null };
  realtime: AnalyticsGaRealtimeStats;
}

// ── YouTube Data API quota ────────────────────────────────────────────────

export interface AnalyticsYoutubeQuota {
  used: number;
  budget: number;
  percent_used: number;
  alert_threshold_percent: number;
  /** Next reset (midnight Pacific), ISO. */
  resets_at: string;
}

export interface AnalyticsDashboardResponse {
  data: AnalyticsDashboardStats;
}
