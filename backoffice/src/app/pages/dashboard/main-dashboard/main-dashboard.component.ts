import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import { NgApexchartsModule } from 'ng-apexcharts';

import type {
  MainDashboardStats,
  MainHighlightRow,
  MainLiveStreamRow,
  MainRecentUserRow,
} from 'src/app/models/main-dashboard.models';
import { MainDashboardService } from 'src/app/services/main-dashboard.service';
import { CommonSharedModule } from 'src/app/shared/common.module';

@Component({
  selector: 'app-main-dashboard',
  standalone: true,
  imports: [CommonModule, TablerIconsModule, NgApexchartsModule, RouterLink, CommonSharedModule],
  templateUrl: './main-dashboard.component.html',
})
export class MainDashboardComponent implements OnInit {
  private readonly dashboardService = inject(MainDashboardService);

  public readonly loading = signal(true);
  public readonly error = signal<string | null>(null);
  public readonly stats = signal<MainDashboardStats | null>(null);

  public readonly appUsersTotal = computed(() => this.stats()?.app_users_total ?? 0);
  public readonly appUsersNew7d = computed(() => this.stats()?.app_users_new_7d ?? 0);
  public readonly liveStreamsTotal = computed(() => this.stats()?.live_streams_total ?? 0);
  public readonly liveStreamsOnAir = computed(() => this.stats()?.live_streams_on_air ?? 0);
  public readonly highlightsTotal = computed(() => this.stats()?.highlights_total ?? 0);
  public readonly highlightsPublished = computed(() => this.stats()?.highlights_published ?? 0);
  public readonly postReportsOpen = computed(() => this.stats()?.post_reports_open ?? 0);
  public readonly userReportsOpen = computed(() => this.stats()?.user_reports_open ?? 0);
  public readonly supportOpen = computed(() => this.stats()?.support_open ?? 0);

  public readonly usersByActivePlatform = computed(() => this.stats()?.users_by_active_platform ?? []);
  public readonly userGrowthLabels = computed(() => this.stats()?.user_growth_labels ?? []);
  public readonly userGrowthCounts = computed(() => this.stats()?.user_growth_counts ?? []);
  public readonly userGrowth30dDates = computed(() => this.stats()?.user_growth_30d_dates ?? []);
  public readonly userGrowth30dCounts = computed(() => this.stats()?.user_growth_30d_counts ?? []);
  public readonly recentUsers = computed(() => this.stats()?.recent_users ?? []);
  public readonly liveStreamsRecent = computed(() => this.stats()?.live_streams_recent ?? []);
  public readonly highlightsRecent = computed(() => this.stats()?.highlights_recent ?? []);

  public readonly platformSeries = computed(() => this.usersByActivePlatform().map((row) => row.count));
  public readonly platformLabels = computed(() => this.usersByActivePlatform().map((row) => row.label));

  public readonly userGrowthSeries = computed(() => [
    {
      name: 'New Users',
      data: this.userGrowthCounts(),
    },
  ]);

  public readonly userGrowth30dSeries = computed(() => [
    {
      name: 'New Users',
      data: this.userGrowth30dCounts(),
    },
  ]);

  public readonly userGrowthBarChart = {
    type: 'bar' as const,
    height: 240,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
  };

  public readonly userGrowthBarPlotOptions = {
    bar: { horizontal: false, columnWidth: '55%', borderRadius: 4 },
  };

  public readonly userGrowthBarColors = ['var(--info)'];

  public readonly userGrowth30dAreaChart = {
    type: 'area' as const,
    height: 260,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
    zoom: { enabled: false },
  };

  public readonly userGrowth30dStroke = { curve: 'smooth' as const, width: 2 };

  public readonly userGrowth30dFill = {
    type: 'gradient',
    gradient: { shadeIntensity: 0.1, opacityFrom: 0.4, opacityTo: 0.05, stops: [0, 100] },
  };

  public readonly userGrowth30dColors = ['var(--accent)'];

  public readonly userGrowth30dYaxis = {
    decimalsInFloat: 0,
    labels: { style: { colors: 'var(--n-60)' }, formatter: (v: number) => String(Math.round(v)) },
  };

  public readonly platformDonutChart = {
    type: 'donut' as const,
    height: 240,
    fontFamily: 'inherit',
    toolbar: { show: false },
    foreColor: 'var(--n-60)',
  };

  public readonly platformColors = ['var(--accent)', 'var(--info)', 'var(--warning)', 'var(--chart-neutral)'];

  public readonly platformLegend = {
    position: 'bottom' as const,
    fontSize: '11px',
    labels: { colors: 'var(--n-60)' },
  };

  public readonly platformPlotOptions = {
    pie: {
      donut: {
        size: '58%',
        labels: {
          show: true,
          name: { color: 'var(--n-60)' },
          value: { color: 'var(--n-90)' },
          total: {
            show: true,
            label: 'Users',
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

  public hasUserGrowthData(): boolean {
    return this.hasSeries(this.userGrowthCounts());
  }

  public hasUserGrowth30dData(): boolean {
    return this.hasSeries(this.userGrowth30dCounts());
  }

  public hasPlatformData(): boolean {
    return this.appUsersTotal() > 0 && this.hasSeries(this.platformSeries());
  }

  public displayName(u: MainRecentUserRow): string {
    return u.nickname || u.name || `User #${u.id}`;
  }

  public formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  }

  public streamStatusLabel(status: string | null): string {
    if (!status) return '—';
    return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  /** Match ActivePlatformEnum::label() so list copy matches the platforms donut. */
  public platformLabel(platform: string | null | undefined): string {
    switch ((platform ?? 'untracked').toLowerCase()) {
      case 'web':
        return 'Web';
      case 'ios':
        return 'iOS';
      case 'android':
        return 'Android';
      default:
        return 'Untracked';
    }
  }

  public highlightViews(h: MainHighlightRow): string {
    const n = h.views_count ?? 0;
    return `${n} View${n === 1 ? '' : 's'}`;
  }

  public streamSubtitle(s: MainLiveStreamRow): string {
    const parts: string[] = [];
    if (s.provider) parts.push(s.provider);
    if (s.updated_at) parts.push(this.formatDate(s.updated_at));
    return parts.join(' · ');
  }
}
