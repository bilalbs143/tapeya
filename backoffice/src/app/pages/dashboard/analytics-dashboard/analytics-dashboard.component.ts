import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import {
  type ApexChart,
  type ApexFill,
  type ApexLegend,
  type ApexPlotOptions,
  type ApexStroke,
  type ApexTooltip,
  type ApexXAxis,
  type ApexYAxis,
  NgApexchartsModule,
} from 'ng-apexcharts';
import { SelectButton } from 'primeng/selectbutton';

import type { AnalyticsDashboardStats, AnalyticsGaPeriodMetrics } from 'src/app/models/analytics-dashboard.models';
import { AnalyticsDashboardService } from 'src/app/services/analytics-dashboard.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { StatCardTone } from 'src/app/shared/components/stat-card/stat-card.component';

import {
  countryName,
  dayPlural,
  describeDuration,
  flagEmoji,
  formatBytes,
  formatCount,
  formatDuration,
  formatShare,
  heatmapPeak,
  hourLabel,
  percentChange,
  relativeTime,
  share,
  shortDate,
  timeUntil,
  trend,
} from './analytics-dashboard.utils';

/** One plain-English headline at the top of the page. */
interface Insight {
  icon: string;
  tone: StatCardTone;
  strong: string;
  text: string;
  /** Optional next step, e.g. send a push reminder. */
  action?: { label: string; link: string };
}

/** Row in a horizontal bar list (countries, screens, channels, versions). */
interface BarRow {
  label: string;
  value: number;
  display: string;
  percent: number;
  /** Bar width relative to the largest row, 0–100. */
  width: number;
  flag?: string;
  hint?: string;
  badge?: string;
}

const PLATFORM_COLORS = {
  android: 'var(--accent)',
  ios: 'var(--info)',
  web: 'var(--warning)',
} as const;

/** GA default channel groups in plain words; `hint` shows on hover. */
const CHANNEL_LABELS: Record<string, { label: string; hint: string }> = {
  Direct: { label: 'Direct Visit', hint: 'Typed the address, used a bookmark or a link in an app' },
  'Organic Search': { label: 'Search Engines', hint: 'Found tapeya.com on Google or another search engine' },
  'Organic Social': { label: 'Social Media', hint: 'Clicked a link in a social media post' },
  'Paid Social': { label: 'Social Ads', hint: 'Clicked a paid social media ad' },
  'Paid Search': { label: 'Search Ads', hint: 'Clicked a paid search ad' },
  Referral: { label: 'Other Websites', hint: 'Clicked a link on another website' },
  Email: { label: 'Email', hint: 'Clicked a link in an email' },
  Unassigned: { label: 'Unknown', hint: 'Google Analytics could not tell where they came from' },
};

/** Background refresh cadence; the API caches ~30s so this never hammers GA. */
const REFRESH_MS = 60_000;

interface ChartPalette {
  android: string;
  ios: string;
  web: string;
  neutral: string;
}

/**
 * ApexCharts derives gradient stops from series colours, which fails on
 * `var(--token)` (fills render grey). Resolve the tokens to real colours and
 * re-read them whenever `html.dark-theme` flips.
 */
function readPalette(): ChartPalette {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    android: token('--accent', '#0d6a57'),
    ios: token('--info', '#3b6ca8'),
    web: token('--warning', '#c4841a'),
    neutral: token('--n-45', '#8a9088'),
  };
}

@Component({
  selector: 'app-analytics-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TablerIconsModule, NgApexchartsModule, SelectButton, CommonSharedModule],
  templateUrl: './analytics-dashboard.component.html',
  styleUrl: './analytics-dashboard.component.scss',
})
export class AnalyticsDashboardComponent implements OnInit {
  private readonly dashboardService = inject(AnalyticsDashboardService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly loading = signal(true);
  public readonly refreshing = signal(false);
  public readonly error = signal<string | null>(null);
  public readonly stats = signal<AnalyticsDashboardStats | null>(null);
  /** Ticks every 30s so "updated 2 min ago" stays honest. */
  public readonly now = signal(Date.now());
  /** Theme colours resolved for ApexCharts (see readPalette). */
  public readonly palette = signal<ChartPalette>(readPalette());

  public readonly contentTab = signal<'app' | 'web'>('app');
  public readonly contentTabOptions = [
    { label: 'In the App', value: 'app' },
    { label: 'On the Website', value: 'web' },
  ];

  // ── Raw slices ──────────────────────────────────────────────────────────

  public readonly ga = computed(() => this.stats()?.google_analytics ?? null);
  public readonly cf = computed(() => this.stats()?.cloudflare ?? null);
  public readonly yt = computed(() => this.stats()?.youtube_quota ?? null);

  public readonly gaConfigured = computed(() => this.ga()?.configured === true);
  public readonly cfConfigured = computed(() => this.cf()?.configured === true);

  /** GA is configured but every core number came back empty (API error). */
  public readonly gaUnavailable = computed(() => this.gaConfigured() && this.ga()?.overview.current.active_users == null);
  public readonly gaReady = computed(() => this.gaConfigured() && !this.gaUnavailable());

  public readonly current = computed<AnalyticsGaPeriodMetrics | null>(() => this.ga()?.overview.current ?? null);
  public readonly previous = computed<AnalyticsGaPeriodMetrics | null>(() => this.ga()?.overview.previous ?? null);
  public readonly realtime = computed(() => this.ga()?.realtime ?? null);

  public readonly periodLabel = computed(() => {
    const p = this.ga()?.period;
    return p ? `${shortDate(p.current_start)} – ${shortDate(p.current_end)}` : 'Last 7 days';
  });

  public readonly updatedAgo = computed(() => relativeTime(this.stats()?.generated_at, this.now()));

  // ── KPI strip ───────────────────────────────────────────────────────────

  public readonly peopleTrend = computed(() => trend(this.current()?.active_users, this.previous()?.active_users));
  public readonly newPeopleTrend = computed(() => trend(this.current()?.new_users, this.previous()?.new_users));
  public readonly visitsTrend = computed(() => trend(this.current()?.sessions, this.previous()?.sessions));
  public readonly durationTrend = computed(() =>
    trend(this.current()?.avg_session_duration_sec, this.previous()?.avg_session_duration_sec)
  );

  /** Share of the monthly audience that shows up on a given day. */
  public readonly stickiness = computed(() => {
    const a = this.ga()?.overview.actives;
    return a?.dau != null && a?.mau ? Math.round(share(a.dau, a.mau)) : null;
  });

  public readonly dailyTotals = computed(() => {
    const d = this.ga()?.daily;
    if (!d) return [];
    return d.dates.map((_, i) => (d.ios[i] ?? 0) + (d.android[i] ?? 0) + (d.web[i] ?? 0));
  });

  public readonly peopleSparkSeries = computed(() => [{ name: 'People', data: this.dailyTotals() }]);
  public readonly newPeopleSparkSeries = computed(() => [{ name: 'New People', data: this.ga()?.daily.new_users ?? [] }]);

  // ── Headlines ───────────────────────────────────────────────────────────

  public readonly insights = computed<Insight[]>(() => {
    const ga = this.ga();
    if (!this.gaReady() || !ga) return [];
    const out: Insight[] = [];

    // Headlines add what the KPI tiles can't say at a glance — so no
    // "N people this week" here (that is the first tile).
    const people = ga.overview.current.active_users ?? 0;

    const peak = heatmapPeak(ga.heatmap.matrix);
    if (peak) {
      out.push({
        icon: 'clock-hour-9',
        tone: 'info',
        strong: `${dayPlural(ga.heatmap.days[peak.day] ?? '')} around ${hourLabel(peak.hour)}`,
        text: 'is when the most fans are online — a good time for big matches and posts.',
      });
    }

    const countries = ga.countries;
    const totalCountry = countries.reduce((sum, c) => sum + c.active_users, 0);
    if (countries.length && people > 0) {
      const top = countries[0];
      const second = countries[1];
      out.push({
        icon: 'map-pin',
        tone: 'primary',
        strong: `${formatShare(share(top.active_users, Math.max(people, totalCountry)))} of fans`,
        text: `are in ${top.name}${second ? `, followed by ${second.name}` : ''}.`,
      });
    }

    const versions = ga.app_versions;
    const versionTotal = versions.reduce((sum, v) => sum + v.active_users, 0);
    const latest = versions.find((v) => v.latest);
    if (latest && versionTotal > 0) {
      const outdated = share(versionTotal - latest.active_users, versionTotal);
      out.push(
        outdated >= 5
          ? {
              icon: 'download',
              tone: 'warning',
              strong: `${formatShare(outdated)} of app users`,
              text: `are still on an older version — remind them to update to ${latest.version}.`,
              action: { label: 'Send an Update Reminder', link: '/engagement/push-notifications' },
            }
          : {
              icon: 'circle-check',
              tone: 'success',
              strong: 'Almost Everyone',
              text: `is on the latest app version (${latest.version}).`,
            }
      );
    }

    const nvr = this.newVsReturning();
    if (nvr) {
      out.push({
        icon: 'users',
        tone: nvr.returningPercent >= 50 ? 'success' : 'info',
        strong: `${nvr.returningPercent}% of this week's people`,
        text:
          nvr.returningPercent >= 50
            ? 'had used Tapeya before — fans are coming back.'
            : 'had used Tapeya before; most were trying it for the first time.',
      });
    }

    const duration = ga.overview.current.avg_session_duration_sec;
    if (out.length < 4 && duration) {
      out.push({
        icon: 'hourglass',
        tone: 'info',
        strong: `About ${describeDuration(duration)}`,
        text: 'is how long people stay each time they open Tapeya.',
      });
    }

    return out.slice(0, 4);
  });

  // ── Daily trend (stacked by platform) ───────────────────────────────────

  public readonly hasDaily = computed(() => this.dailyTotals().some((v) => v > 0));

  public readonly dailySeries = computed(() => {
    const d = this.ga()?.daily;
    if (!d) return [];
    return [
      { name: 'Android', data: d.android },
      { name: 'iOS', data: d.ios },
      { name: 'Website', data: d.web },
    ];
  });

  public readonly dailyCategories = computed(() => (this.ga()?.daily.dates ?? []).map((iso) => shortDate(iso)));

  public readonly busiestDay = computed(() => {
    const totals = this.dailyTotals();
    const dates = this.ga()?.daily.dates ?? [];
    if (!totals.length) return null;
    const max = Math.max(...totals);
    if (max <= 0) return null;
    const i = totals.indexOf(max);
    return { label: shortDate(dates[i], true), value: max };
  });

  /**
   * Stacked columns, not stacked areas: Apex fills every stacked area down to
   * the baseline, so translucent layers overlap and blend into grey.
   */
  /** Fills `.an-daily-plot`, which stretches to the Right Now card's height (min 300px). */
  public readonly dailyChart: ApexChart = { type: 'bar', height: '100%', stacked: true, redrawOnParentResize: true };
  public readonly dailyPlotOptions: ApexPlotOptions = {
    bar: { columnWidth: '64%', borderRadius: 3, borderRadiusApplication: 'end', borderRadiusWhenStacked: 'last' },
  };
  public readonly dailyColors = computed(() => [this.palette().android, this.palette().ios, this.palette().web]);
  public readonly areaStroke: ApexStroke = { curve: 'smooth', width: 2 };
  /**
   * Tinted fade under each line. shadeIntensity 0 keeps the hue (Apex's default
   * shade greys it out). Apex applies opacity twice (rgba alpha × stop-opacity),
   * so 0.55 → ~0.3 on screen.
   */
  public readonly areaFill: ApexFill = {
    type: 'gradient',
    gradient: { shade: 'light', type: 'vertical', shadeIntensity: 0, opacityFrom: 0.55, opacityTo: 0.12, stops: [0, 100] },
  };
  public readonly countYaxis: ApexYAxis = {
    labels: { formatter: (v: number) => formatCount(v) },
  };
  public readonly countTooltip: ApexTooltip = {
    shared: true,
    intersect: false,
    y: { formatter: (v: number) => `${formatCount(v)} people` },
  };
  public readonly legendTop: ApexLegend = { position: 'top', horizontalAlign: 'right', offsetY: 0 };

  public readonly dailyXaxis = computed<ApexXAxis>(() => ({
    categories: this.dailyCategories(),
    tickAmount: 6,
    labels: { rotate: 0, hideOverlappingLabels: true },
  }));

  // ── KPI sparklines ──────────────────────────────────────────────────────

  public readonly sparkChart: ApexChart = {
    type: 'area',
    height: 48,
    sparkline: { enabled: true },
    animations: { enabled: false },
  };
  public readonly sparkStroke: ApexStroke = { curve: 'smooth', width: 1.5 };
  public readonly sparkTooltip: ApexTooltip = { enabled: false };
  public readonly sparkColors = computed(() => [this.palette().android]);
  public readonly sparkInfoColors = computed(() => [this.palette().ios]);

  // ── Right now (realtime) ────────────────────────────────────────────────

  public readonly liveCount = computed(() => this.realtime()?.active_users ?? null);

  public readonly liveMinutes = computed(() => {
    const values = this.realtime()?.per_minute ?? [];
    const max = Math.max(1, ...values);
    return values.map((value, i) => ({
      value,
      height: value > 0 ? Math.max(8, Math.round((value / max) * 100)) : 0,
      label: `${29 - i === 0 ? 'This minute' : `${29 - i} min ago`}: ${value} ${value === 1 ? 'person' : 'people'}`,
    }));
  });

  public readonly livePlatforms = computed(() =>
    (this.realtime()?.by_platform ?? []).map((p) => ({
      ...p,
      color: PLATFORM_COLORS[p.platform as keyof typeof PLATFORM_COLORS] ?? 'var(--n-45)',
    }))
  );

  public readonly liveScreens = computed(() => {
    const rows = this.realtime()?.screens ?? [];
    return this.toBarRows(rows.map((r) => ({ label: r.label, value: r.active_users, hint: r.path })));
  });

  public readonly liveCountries = computed(() =>
    (this.realtime()?.countries ?? [])
      .slice(0, 3)
      .map((c) => `${flagEmoji(c.code)} ${c.name} ${formatCount(c.active_users)}`)
      .join('   ')
  );

  // ── Audience breakdowns ─────────────────────────────────────────────────

  public readonly countryRows = computed(() => {
    const ga = this.ga();
    if (!ga) return [];
    const total = Math.max(
      ga.overview.current.active_users ?? 0,
      ga.countries.reduce((s, c) => s + c.active_users, 0)
    );
    return this.toBarRows(
      ga.countries.slice(0, 6).map((c) => ({ label: c.name, value: c.active_users, flag: flagEmoji(c.code) })),
      total
    );
  });

  public readonly platformRows = computed(() => this.ga()?.platforms ?? []);
  public readonly platformTotal = computed(() => this.platformRows().reduce((s, p) => s + p.active_users_7d, 0));
  public readonly devicesSeries = computed(() => this.platformRows().map((p) => p.active_users_7d));
  public readonly devicesLabels = computed(() => this.platformRows().map((p) => this.platformName(p.platform)));
  public readonly devicesColors = computed(() => {
    const palette = this.palette();
    return this.platformRows().map((p) => palette[p.platform as keyof ChartPalette] ?? palette.neutral);
  });
  public readonly devicesLegend = computed(() =>
    this.platformRows().map((p) => ({
      name: this.platformName(p.platform),
      color: PLATFORM_COLORS[p.platform as keyof typeof PLATFORM_COLORS] ?? 'var(--n-45)',
      value: formatCount(p.active_users_7d),
      percent: formatShare(share(p.active_users_7d, this.platformTotal())),
      change: this.changeBadge(p.active_users_7d, p.previous_active_users_7d),
    }))
  );

  public readonly donutChart: ApexChart = { type: 'donut', height: 200 };
  public readonly donutPlotOptions: ApexPlotOptions = {
    pie: {
      donut: {
        size: '72%',
        labels: {
          show: true,
          name: { color: 'var(--n-60)', offsetY: 18 },
          value: { color: 'var(--n-90)', offsetY: -14, formatter: (v: string) => formatCount(Number(v)) },
          total: {
            show: true,
            label: 'People',
            color: 'var(--n-60)',
            formatter: (w: { globals: { seriesTotals: number[] } }) =>
              formatCount(w.globals.seriesTotals.reduce((a, b) => a + b, 0)),
          },
        },
      },
    },
  };
  public readonly donutTooltip: ApexTooltip = {
    y: { formatter: (v: number) => `${formatCount(v)} people` },
  };

  public readonly newVsReturning = computed(() => {
    const n = this.ga()?.new_vs_returning;
    if (n?.new == null || n?.returning == null) return null;
    const total = n.new + n.returning;
    if (total <= 0) return null;
    return {
      newPercent: Math.round(share(n.new, total)),
      returningPercent: 100 - Math.round(share(n.new, total)),
      new: formatCount(n.new),
      returning: formatCount(n.returning),
    };
  });

  public readonly versionRows = computed(() => {
    const versions = this.ga()?.app_versions ?? [];
    const total = versions.reduce((s, v) => s + v.active_users, 0);
    return this.toBarRows(
      versions.map((v) => ({ label: v.version, value: v.active_users, badge: v.latest ? 'Latest' : undefined })),
      total
    );
  });

  // ── When fans are online (heatmap) ──────────────────────────────────────

  public readonly heatmap = computed(() => {
    const h = this.ga()?.heatmap;
    if (!h?.matrix?.length) return null;
    const max = Math.max(1, ...h.matrix.flat());
    const peak = heatmapPeak(h.matrix);
    return {
      peak: peak ? `${dayPlural(h.days[peak.day])} around ${hourLabel(peak.hour)}` : null,
      rows: h.matrix.map((row, day) => ({
        day: h.days[day],
        cells: row.map((value, hour) => ({
          // Quantise into 6 steps so similar hours read as the same shade.
          level: value <= 0 ? 0 : Math.max(1, Math.ceil((value / max) * 5)),
          title: `${dayPlural(h.days[day])} ${hourLabel(hour)} · ${formatCount(value)} people`,
          peak: peak?.day === day && peak?.hour === hour,
        })),
      })),
    };
  });

  public readonly heatmapHours = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({ hour: h, label: hourLabel(h) }));

  /** Three busiest day/hour slots — readable summary for keyboard, screen-reader and phone users. */
  public readonly heatmapTopTimes = computed(() => {
    const h = this.ga()?.heatmap;
    if (!h?.matrix?.length) return [];
    return h.matrix
      .flatMap((row, day) => row.map((value, hour) => ({ day, hour, value })))
      .filter((cell) => cell.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3)
      .map((cell) => ({
        label: `${h.days[cell.day]} ${hourLabel(cell.hour)}`,
        value: `${formatCount(cell.value)} people`,
      }));
  });

  // ── What people look at ─────────────────────────────────────────────────

  public readonly contentRows = computed(() => {
    const ga = this.ga();
    if (!ga) return [];
    const rows = this.contentTab() === 'app' ? ga.top_screens : ga.top_pages;
    return this.toBarRows(rows.map((r) => ({ label: r.label, value: r.views, hint: r.path })));
  });

  public readonly channelRows = computed(() => {
    const channels = this.ga()?.channels ?? [];
    const total = channels.reduce((s, c) => s + c.sessions, 0);
    return this.toBarRows(
      channels.map((c) => ({ label: this.channelName(c.name), value: c.sessions, hint: this.channelHint(c.name) })),
      total
    );
  });

  public readonly webTrend = computed(() => trend(this.ga()?.web.current.active_users, this.ga()?.web.previous.active_users));

  // ── Cloudflare (servers & CDN) ──────────────────────────────────────────

  /** Configured, but the last fetch returned nothing (Cloudflare error / plan limits). */
  public readonly cfHasData = computed(() => typeof this.cf()?.requests_24h === 'number');

  public readonly cfRequestsTrend = computed(() =>
    trend(this.cf()?.requests_24h, this.cf()?.previous?.requests, 'the day before')
  );

  public readonly cfSuccessRate = computed(() => {
    const s = this.cf()?.status;
    if (!s) return null;
    const total = s.success + s.redirect + s.client_error + s.server_error;
    if (total <= 0) return null;
    const ok = share(total - s.server_error, total);
    return ok >= 99.95 ? '99.9%+' : `${ok.toFixed(ok >= 99 ? 2 : 1)}%`;
  });

  public readonly hasCfHourly = computed(() => (this.cf()?.hourly.requests ?? []).some((v) => v > 0));

  public readonly cfHourlySeries = computed(() => {
    const h = this.cf()?.hourly;
    if (!h) return [];
    return [
      { name: 'Served from Cache', data: h.cached },
      { name: 'Sent to Our Servers', data: h.requests.map((r, i) => Math.max(0, r - (h.cached[i] ?? 0))) },
    ];
  });

  public readonly cfHourlyXaxis = computed<ApexXAxis>(() => ({
    categories: (this.cf()?.hourly.hours ?? []).map((iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric' })),
    tickAmount: 8,
    labels: { rotate: 0, hideOverlappingLabels: true },
  }));

  public readonly cfBarChart: ApexChart = { type: 'bar', height: 240, stacked: true };
  public readonly cfBarColors = computed(() => [this.palette().android, this.palette().neutral]);
  public readonly cfBarPlotOptions: ApexPlotOptions = { bar: { columnWidth: '62%', borderRadius: 2 } };
  public readonly cfTooltip: ApexTooltip = {
    shared: true,
    intersect: false,
    y: { formatter: (v: number) => `${formatCount(v)} requests` },
  };

  public readonly cfCountries = computed(() => {
    const rows = this.cf()?.countries ?? [];
    const total = this.cf()?.requests_24h ?? rows.reduce((s, r) => s + r.requests, 0);
    return this.toBarRows(
      rows.map((r) => ({ label: countryName(r.code), value: r.requests, flag: flagEmoji(r.code) })),
      total
    );
  });

  // ── YouTube budget ──────────────────────────────────────────────────────

  public readonly ytPercent = computed(() => Math.min(100, Math.max(0, this.yt()?.percent_used ?? 0)));
  public readonly ytTone = computed<StatCardTone>(() => {
    const p = this.yt()?.percent_used ?? 0;
    if (p >= 100) return 'danger';
    if (p >= (this.yt()?.alert_threshold_percent ?? 80)) return 'warning';
    return 'success';
  });
  public readonly ytResetsIn = computed(() => timeUntil(this.yt()?.resets_at, this.now()));

  // ── External links ──────────────────────────────────────────────────────

  public readonly gaUrl = computed(() => {
    const id = this.ga()?.property_id?.trim() || '540016430';
    return `https://analytics.google.com/analytics/web/#/a396640837p${id}/reports/intelligenthome`;
  });

  // ── Template helpers ────────────────────────────────────────────────────

  public readonly formatCount = formatCount;
  public readonly formatBytes = formatBytes;
  public readonly formatDuration = formatDuration;

  public ngOnInit(): void {
    this.load();

    const refresh = setInterval(() => {
      if (document.visibilityState === 'visible') this.load(true);
    }, REFRESH_MS);
    const tick = setInterval(() => this.now.set(Date.now()), 30_000);
    const themeObserver = new MutationObserver(() => this.palette.set(readPalette()));
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.destroyRef.onDestroy(() => {
      clearInterval(refresh);
      clearInterval(tick);
      themeObserver.disconnect();
    });
  }

  /** `silent` keeps the page on screen and only swaps the numbers. */
  public load(silent = false): void {
    if (silent) this.refreshing.set(true);
    this.dashboardService.getStats().subscribe({
      next: (res) => {
        this.stats.set(res.data);
        this.now.set(Date.now());
        this.loading.set(false);
        this.refreshing.set(false);
        this.error.set(null);
      },
      error: (err) => {
        this.loading.set(false);
        this.refreshing.set(false);
        // Keep the last good numbers on a failed background refresh.
        if (!this.stats()) this.error.set(err?.message ?? 'Failed to load analytics dashboard.');
      },
    });
  }

  private platformName(platform: string): string {
    return platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : platform === 'web' ? 'Website' : platform;
  }

  /** GA channel group names → short words a non-marketer understands (bar labels). */
  private channelName(name: string): string {
    return CHANNEL_LABELS[name]?.label ?? name;
  }

  /** Longer explanation for the row tooltip. */
  private channelHint(name: string): string {
    return CHANNEL_LABELS[name]?.hint ?? name;
  }

  /** "↑ 11%" / "↓ 4%" week-over-week badge; null when there is no baseline. */
  private changeBadge(current: number, previous: number): { text: string; direction: 'up' | 'down' | 'flat' } | null {
    const change = percentChange(current, previous);
    if (change === null) return null;
    if (Math.abs(change) < 2) return { text: '≈ 0%', direction: 'flat' };
    const rounded = Math.round(Math.abs(change));
    return change > 0 ? { text: `↑ ${rounded}%`, direction: 'up' } : { text: `↓ ${rounded}%`, direction: 'down' };
  }

  private toBarRows(
    rows: { label: string; value: number; flag?: string; hint?: string; badge?: string }[],
    total?: number
  ): BarRow[] {
    const sum = total ?? rows.reduce((s, r) => s + r.value, 0);
    const max = Math.max(1, ...rows.map((r) => r.value));
    return rows.map((r) => ({
      ...r,
      display: formatCount(r.value),
      percent: share(r.value, sum),
      width: Math.max(2, Math.round((r.value / max) * 100)),
    }));
  }

  public formatShare(value: number): string {
    return formatShare(value);
  }
}
