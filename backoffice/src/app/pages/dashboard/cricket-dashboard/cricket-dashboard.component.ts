import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import { NgApexchartsModule } from 'ng-apexcharts';

import type { CricketDashboardStats, LiveMatchRow, QuickMatchRow, RecentMatchRow } from 'src/app/models/cricket-dashboard.models';
import { CricketDashboardService } from 'src/app/services/cricket/cricket-dashboard.service';
import { CommonSharedModule } from 'src/app/shared/common.module';

@Component({
  selector: 'app-cricket-dashboard',
  standalone: true,
  imports: [CommonModule, TablerIconsModule, NgApexchartsModule, RouterLink, CommonSharedModule],
  templateUrl: './cricket-dashboard.component.html',
})
export class CricketDashboardComponent implements OnInit {
  private readonly dashboardService = inject(CricketDashboardService);

  public readonly loading = signal(true);
  public readonly error = signal<string | null>(null);
  public readonly stats = signal<CricketDashboardStats | null>(null);

  public readonly tournamentsTotal = computed(() => this.stats()?.tournaments_total ?? 0);
  public readonly tournamentsActive = computed(() => this.stats()?.tournaments_active ?? 0);
  public readonly matchesTotal = computed(() => this.stats()?.matches_total ?? 0);
  public readonly matchesCompleted = computed(() => this.stats()?.matches_completed ?? 0);
  public readonly teamsTotal = computed(() => this.stats()?.teams_total ?? 0);
  public readonly quickMatchesTotal = computed(() => this.stats()?.quick_matches_total ?? 0);
  public readonly quickMatchesLive = computed(() => this.stats()?.quick_matches_live ?? 0);
  public readonly quickMatchesCompleted7d = computed(() => this.stats()?.quick_matches_completed_7d ?? 0);

  public readonly phaseCounts = computed(() => this.stats()?.phase_counts ?? { upcoming: 0, live: 0, completed: 0 });
  public readonly matchStatusCounts = computed(
    () =>
      this.stats()?.match_status_counts ?? {
        scheduled: 0,
        toss_done: 0,
        in_progress: 0,
        completed: 0,
        cancelled: 0,
      }
  );

  public readonly tournamentsByType = computed(() => this.stats()?.tournaments_by_type ?? []);
  public readonly topTeamsByWins = computed(() => this.stats()?.top_teams_by_wins ?? []);
  public readonly topTeamsMaxWins = computed(() => this.topTeamsByWins().reduce((m, t) => Math.max(m, t.wins), 1));

  public readonly matchActivityDates = computed(() => this.stats()?.match_activity_dates ?? []);
  public readonly matchActivityCounts = computed(() => this.stats()?.match_activity_counts ?? []);
  public readonly quickMatchActivityDates = computed(() => this.stats()?.quick_matches_activity_dates ?? []);
  public readonly quickMatchActivityCounts = computed(() => this.stats()?.quick_matches_activity_counts ?? []);

  public readonly tournamentsMonthlyLabels = computed(() => this.stats()?.tournaments_monthly_labels ?? []);
  public readonly tournamentsMonthlyCounts = computed(() => this.stats()?.tournaments_monthly_counts ?? []);

  public readonly liveMatches = computed(() => this.stats()?.live_matches ?? []);
  public readonly recentMatches = computed(() => this.stats()?.recent_matches ?? []);
  public readonly recentQuickMatches = computed(() => this.stats()?.recent_quick_matches ?? []);
  public readonly recentTournaments = computed(() => this.stats()?.recent_tournaments ?? []);

  public readonly phaseSeries = computed(() => [
    {
      name: 'Tournaments',
      data: [this.phaseCounts().upcoming, this.phaseCounts().live, this.phaseCounts().completed],
    },
  ]);

  public readonly matchStatusSeries = computed(() => {
    const s = this.matchStatusCounts();
    return [s.scheduled, s.toss_done, s.in_progress, s.completed, s.cancelled];
  });

  public readonly formatBarSeries = computed(() => [
    {
      name: 'Tournaments',
      data: this.tournamentsByType().map((f) => f.count),
    },
  ]);

  public readonly formatBarCategories = computed(() => this.tournamentsByType().map((f) => f.label));

  public readonly activitySeries = computed(() => [
    {
      name: 'Matches Created',
      data: this.matchActivityCounts(),
    },
  ]);

  public readonly quickActivitySeries = computed(() => [
    {
      name: 'Quick Matches',
      data: this.quickMatchActivityCounts(),
    },
  ]);

  public readonly tournamentsCreatedSeries = computed(() => [
    {
      name: 'Tournaments Created',
      data: this.tournamentsMonthlyCounts(),
    },
  ]);

  public readonly phaseBarChart = {
    type: 'bar' as const,
    height: 280,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
  };

  public readonly phaseBarPlotOptions = {
    bar: { horizontal: false, columnWidth: '52%', borderRadius: 6, distributed: true },
  };

  public readonly phaseBarDataLabels = {
    enabled: true,
    offsetY: -4,
    style: { fontSize: '12px', fontWeight: 600 },
  };

  public readonly phaseBarXaxis = {
    categories: ['Upcoming', 'Live', 'Completed'],
    labels: { style: { fontSize: '12px', colors: 'var(--n-60)' } },
  };

  public readonly phaseBarYaxis = {
    decimalsInFloat: 0,
    labels: { style: { colors: 'var(--n-60)' }, formatter: (v: number) => String(Math.round(v)) },
  };

  public readonly phaseBarColors = ['var(--chart-upcoming)', 'var(--chart-live)', 'var(--chart-completed)'];
  public readonly phaseBarLegend = { show: false };

  public readonly matchStatusDonutChart = {
    type: 'donut' as const,
    height: 280,
    fontFamily: 'inherit',
    toolbar: { show: false },
    foreColor: 'var(--n-60)',
  };

  public readonly matchStatusLabels = ['Scheduled', 'Toss Done', 'In Progress', 'Completed', 'Cancelled'];

  public readonly matchStatusColors = [
    'var(--chart-upcoming)',
    'var(--chart-toss)',
    'var(--chart-live)',
    'var(--chart-completed)',
    'var(--chart-cancelled)',
  ];

  public readonly matchStatusDonutLegend = {
    position: 'bottom' as const,
    fontSize: '12px',
    labels: { colors: 'var(--n-60)' },
  };

  public readonly matchStatusPlotOptions = {
    pie: {
      donut: {
        size: '62%',
        labels: {
          show: true,
          name: { color: 'var(--n-60)' },
          value: { color: 'var(--n-90)' },
          total: {
            show: true,
            label: 'Matches',
            color: 'var(--n-60)',
            formatter: (w: { globals: { seriesTotals: number[] } }): string =>
              String(w.globals.seriesTotals.reduce((a, b) => a + b, 0)),
          },
        },
      },
    },
  };

  public readonly donutPercentDataLabels = {
    enabled: true,
    formatter: (val: string | number | number[] | undefined): string => {
      const n = Array.isArray(val) ? 0 : Number(val ?? 0);
      return n > 0 ? `${n.toFixed(1)}%` : '';
    },
  };

  public readonly matchStatusDataLabels = this.donutPercentDataLabels;

  public readonly formatBarChart = {
    type: 'bar' as const,
    height: 240,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
  };

  public readonly formatBarPlotOptions = {
    bar: { horizontal: true, barHeight: '55%', borderRadius: 4 },
  };

  public readonly formatBarDataLabels = { enabled: false };

  public readonly formatBarYaxis = {
    labels: { style: { colors: 'var(--n-60)', fontSize: '12px' } },
  };

  public readonly formatBarColors = ['var(--accent)'];

  public readonly activityAreaChart = {
    type: 'area' as const,
    height: 240,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
    zoom: { enabled: false },
  };

  public readonly activityAreaStroke = { curve: 'smooth' as const, width: 2 };

  public readonly activityAreaFill = {
    type: 'gradient',
    gradient: { shadeIntensity: 0.1, opacityFrom: 0.4, opacityTo: 0.05, stops: [0, 100] },
  };

  public readonly activityAreaColors = ['var(--accent)'];
  public readonly quickActivityAreaColors = ['var(--info)'];

  public readonly activityAreaYaxis = {
    decimalsInFloat: 0,
    labels: { style: { colors: 'var(--n-60)' }, formatter: (v: number) => String(Math.round(v)) },
  };

  public readonly tournamentsCreatedLineChart = {
    type: 'line' as const,
    height: 240,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
    zoom: { enabled: false },
  };

  public readonly tournamentsCreatedLineStroke = { curve: 'smooth' as const, width: 2 };
  public readonly tournamentsCreatedLineColors = ['var(--info)'];

  public readonly chartGrid = { strokeDashArray: 4, borderColor: 'var(--n-20)' };

  public ngOnInit(): void {
    this.dashboardService.getStats().subscribe({
      next: (res) => {
        this.stats.set(res.data);
        this.loading.set(false);
        this.error.set(null);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.message ?? 'Failed to load dashboard stats.');
      },
    });
  }

  public hasSeries(series: number[]): boolean {
    return series?.some((v) => v > 0) ?? false;
  }

  public hasFormatData(): boolean {
    return this.tournamentsByType().length > 0;
  }

  public hasActivityData(): boolean {
    return this.hasSeries(this.matchActivityCounts());
  }

  public hasQuickActivityData(): boolean {
    return this.hasSeries(this.quickMatchActivityCounts());
  }

  public hasTournamentsCreatedData(): boolean {
    return this.hasSeries(this.tournamentsMonthlyCounts());
  }

  public hasMatchStatusData(): boolean {
    return this.hasSeries(this.matchStatusSeries());
  }

  public hasPhaseData(): boolean {
    return this.hasSeries(this.phaseSeries()[0]?.data ?? []);
  }

  public matchResultLine(m: RecentMatchRow): string {
    if (m.is_no_result) return 'No result';
    if (!m.winner) return '—';
    if (m.win_by_runs != null && m.win_by_runs > 0) return `${m.winner} won by ${m.win_by_runs} run(s)`;
    if (m.win_by_wickets != null && m.win_by_wickets > 0) return `${m.winner} won by ${m.win_by_wickets} wkt(s)`;
    return `${m.winner} won`;
  }

  public tournamentStatusClass(status: string | null): string {
    return status === 'active' ? 'text-success' : 'text-muted';
  }

  public formatDate(iso: string | null): string {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  }

  public winBarWidth(wins: number, max: number): string {
    return `${Math.round((wins / Math.max(max, 1)) * 100)}%`;
  }

  public liveMatchSubtitle(m: LiveMatchRow): string {
    const parts: string[] = [];
    if (m.overs) parts.push(`${m.overs} ov`);
    if (m.match_date) parts.push(this.formatDate(m.match_date));
    return parts.join(' · ');
  }

  public quickMatchStatusLabel(m: QuickMatchRow): string {
    if (!m.status) return '—';
    return m.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
}
