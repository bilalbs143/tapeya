<?php

namespace App\Services\Analytics;

use Google\Analytics\Data\V1beta\BatchRunReportsRequest;
use Google\Analytics\Data\V1beta\Client\BetaAnalyticsDataClient;
use Google\Analytics\Data\V1beta\DateRange;
use Google\Analytics\Data\V1beta\Dimension;
use Google\Analytics\Data\V1beta\Filter;
use Google\Analytics\Data\V1beta\Filter\InListFilter;
use Google\Analytics\Data\V1beta\Filter\StringFilter;
use Google\Analytics\Data\V1beta\FilterExpression;
use Google\Analytics\Data\V1beta\Metric;
use Google\Analytics\Data\V1beta\OrderBy;
use Google\Analytics\Data\V1beta\OrderBy\MetricOrderBy;
use Google\Analytics\Data\V1beta\RunRealtimeReportRequest;
use Google\Analytics\Data\V1beta\RunReportRequest;
use Google\Auth\Cache\FileSystemCacheItemPool;
use Google\Auth\Credentials\ServiceAccountCredentials;
use Google\Auth\FetchAuthTokenCache;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Promise\Utils;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Firebase apps + tapeya.com audience for the Analytics admin dashboard.
 *
 * Property app-tapeya (540016430) has three streams: Android, iOS (Firebase
 * apps) and the Tapeya Web App (tapeya.com). Apps and web are split with
 * `platform` filters.
 *
 * Periods use complete days only: "this week" is the 7 days ending yesterday
 * and is compared with the 7 days before it. Today's numbers are still being
 * processed by GA (e.g. 1-day active users reads 0 until late in the day), so
 * mixing them in would make every metric look like it is falling.
 *
 * Reports go out in batches of 5 (the Data API maximum) and every batch —
 * plus the realtime calls — is sent concurrently (REST transport over Guzzle),
 * so a cold load costs roughly one round trip, then it is cached. Optional
 * "insight" reports fail soft: if one is rejected the core numbers still render.
 */
class GoogleAnalyticsService
{
    /** @var list<string> */
    private const APP_PLATFORMS = ['iOS', 'Android', 'ios', 'android'];

    private const SUMMARY_CACHE_KEY = 'admin.analytics.ga4.summary.v4';

    private const REALTIME_CACHE_KEY = 'admin.analytics.ga4.realtime.v2';

    private const REALTIME_BACKOFF_KEY = 'admin.analytics.ga4.realtime.backoff';

    /** Days in the "this week" comparison window. */
    private const PERIOD_DAYS = 7;

    /** Days in the daily trend chart. */
    private const TREND_DAYS = 30;

    /** Days of history behind the "when are fans online" heatmap. */
    private const HEATMAP_DAYS = 28;

    /** Metrics shared by every period block, in this order. */
    private const PERIOD_METRICS = [
        'activeUsers',
        'newUsers',
        'sessions',
        'engagedSessions',
        'averageSessionDuration',
        'screenPageViews',
    ];

    /**
     * @return array<string, mixed>
     */
    public function summary(): array
    {
        if (! $this->isConfigured()) {
            return $this->emptySummary(configured: false);
        }

        $ttl = max(60, (int) config('google_analytics.cache_ttl', 600));

        try {
            $payload = Cache::remember(self::SUMMARY_CACHE_KEY, $ttl, fn () => $this->fetchSummary());
            $payload['realtime'] = $this->realtimeSummary();

            return $payload;
        } catch (Throwable $e) {
            Log::warning('GA4 analytics summary failed', ['message' => $e->getMessage()]);

            return $this->emptySummary(configured: true);
        }
    }

    /**
     * Who is using Tapeya right now (GA4 Realtime ≈ last 30 minutes).
     *
     * @return array<string, mixed>
     */
    public function realtimeSummary(): array
    {
        if (! $this->isConfigured()) {
            return $this->emptyRealtime();
        }

        $ttl = max(15, (int) config('google_analytics.realtime_cache_ttl', 30));

        // After a failure (usually GA's hourly token quota) back off instead of
        // retrying on every dashboard refresh, which only burns more quota.
        if (Cache::has(self::REALTIME_BACKOFF_KEY)) {
            return $this->emptyRealtime();
        }

        try {
            return Cache::remember(self::REALTIME_CACHE_KEY, $ttl, fn () => $this->fetchRealtime());
        } catch (Throwable $e) {
            Log::warning('GA4 realtime summary failed', ['message' => $e->getMessage()]);
            Cache::put(self::REALTIME_BACKOFF_KEY, true, now()->addMinutes(5));

            return $this->emptyRealtime();
        }
    }

    public function isConfigured(): bool
    {
        if (trim((string) config('google_analytics.property_id')) === '') {
            return false;
        }

        return $this->credentialsJson() !== null;
    }

    // ---------------------------------------------------------------------
    // Payload shapes
    // ---------------------------------------------------------------------

    /**
     * @return array<string, mixed>
     */
    private function emptySummary(bool $configured): array
    {
        return [
            'configured' => $configured,
            'property_id' => $configured ? (trim((string) config('google_analytics.property_id')) ?: null) : null,
            'period' => $this->periodDates(),
            'overview' => [
                'current' => $this->emptyPeriodMetrics(),
                'previous' => $this->emptyPeriodMetrics(),
                'actives' => $this->nDayActives(null),
            ],
            'apps' => $this->emptyAudienceBlock(),
            'web' => array_merge($this->emptyAudienceBlock(), $this->webMeta()),
            'platforms' => [],
            'daily' => ['dates' => [], 'ios' => [], 'android' => [], 'web' => [], 'new_users' => []],
            'countries' => [],
            'heatmap' => ['days' => self::heatmapDayLabels(), 'matrix' => []],
            'top_screens' => [],
            'top_pages' => [],
            'channels' => [],
            'app_versions' => [],
            'new_vs_returning' => ['new' => null, 'returning' => null],
            'realtime' => $this->emptyRealtime(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function emptyRealtime(): array
    {
        return [
            'active_users' => null,
            'event_count' => null,
            'screen_page_views' => null,
            'apps_active_users' => null,
            'web_active_users' => null,
            'by_platform' => [],
            'per_minute' => [],
            'countries' => [],
            'screens' => [],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function emptyAudienceBlock(): array
    {
        return [
            'dau' => null,
            'wau' => null,
            'mau' => null,
            'current' => $this->emptyPeriodMetrics(),
            'previous' => $this->emptyPeriodMetrics(),
        ];
    }

    /**
     * @return array<string, int|float|null>
     */
    private function emptyPeriodMetrics(): array
    {
        return [
            'active_users' => null,
            'new_users' => null,
            'sessions' => null,
            'engaged_sessions' => null,
            'avg_session_duration_sec' => null,
            'screen_page_views' => null,
        ];
    }

    /**
     * @return array{host: string, stream_id: string|null}
     */
    private function webMeta(): array
    {
        return [
            'host' => (string) config('google_analytics.web_host', 'tapeya.com'),
            'stream_id' => trim((string) config('google_analytics.web_stream_id')) ?: null,
        ];
    }

    /**
     * Calendar dates behind the relative GA ranges (display only). `$yesterday`
     * should be GA's own last complete day (property timezone) when known —
     * the server's UTC calendar can lag it by a day.
     *
     * @return array{days: int, current_start: string, current_end: string, previous_start: string, previous_end: string}
     */
    private function periodDates(?string $yesterday = null): array
    {
        $end = $yesterday !== null ? Carbon::parse($yesterday) : Carbon::yesterday();

        return [
            'days' => self::PERIOD_DAYS,
            'current_start' => $end->copy()->subDays(self::PERIOD_DAYS - 1)->toDateString(),
            'current_end' => $end->toDateString(),
            'previous_start' => $end->copy()->subDays(self::PERIOD_DAYS * 2 - 1)->toDateString(),
            'previous_end' => $end->copy()->subDays(self::PERIOD_DAYS)->toDateString(),
        ];
    }

    /** @return list<string> GA `dayOfWeek` 0 = Sunday. */
    private static function heatmapDayLabels(): array
    {
        return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    }

    // ---------------------------------------------------------------------
    // Historical reports
    // ---------------------------------------------------------------------

    /**
     * @return array<string, mixed>
     */
    private function fetchSummary(): array
    {
        $client = $this->makeClient();
        $property = $this->property();

        $apps = $this->platformInListFilter(self::APP_PLATFORMS);
        $web = $this->platformEqualsFilter('web');
        $periods = $this->comparisonRanges();
        $current = [$this->range(self::PERIOD_DAYS.'daysAgo', 'yesterday')];
        $yesterday = [$this->range('yesterday', 'yesterday')];
        $nDayActives = ['active1DayUsers', 'active7DayUsers', 'active28DayUsers'];

        // Core numbers — if these fail the whole summary falls back to empty.
        $core = [
            $this->report([], self::PERIOD_METRICS, $periods),
            $this->report(['platform'], self::PERIOD_METRICS, $periods),
            $this->report(['platform'], $nDayActives, $yesterday),
            $this->report([], $nDayActives, $yesterday),
            $this->report(['date', 'platform'], ['activeUsers', 'newUsers'], [
                $this->range(self::TREND_DAYS.'daysAgo', 'yesterday'),
            ], limit: 500),
        ];

        // Insight reports — fail soft so one rejected dimension can't blank the page.
        $insightRequests = [
            'countries' => $this->report(['country', 'countryId'], ['activeUsers'], $current, limit: 10, orderBy: 'activeUsers'),
            'heatmap' => $this->report(['dayOfWeek', 'hour'], ['activeUsers'], [
                $this->range(self::HEATMAP_DAYS.'daysAgo', 'yesterday'),
            ], limit: 200),
            'screens' => $this->report(['unifiedScreenName'], ['screenPageViews'], $current, $apps, limit: 80, orderBy: 'screenPageViews'),
            'versions' => $this->report(['appVersion'], ['activeUsers'], $current, $apps, limit: 20, orderBy: 'activeUsers'),
            'new_vs_returning' => $this->report(['newVsReturning'], ['activeUsers'], $current),
            'pages' => $this->report(['pagePath'], ['screenPageViews'], $current, $web, limit: 80, orderBy: 'screenPageViews'),
            'channels' => $this->report(['sessionDefaultChannelGroup'], ['sessions'], $current, $web, limit: 10, orderBy: 'sessions'),
        ];

        [$coreRows, $insights] = $this->runReports($client, $property, $core, $insightRequests);
        [$totals, $byPlatform, $activesByPlatform, $activesTotal, $daily] = $coreRows;

        $dailySeries = $this->dailySeries($daily);
        $appsBlock = $this->audienceBlock($byPlatform, $activesByPlatform, ['ios', 'android']);
        $webBlock = array_merge($this->audienceBlock($byPlatform, $activesByPlatform, ['web']), $this->webMeta());

        return [
            'configured' => true,
            'property_id' => trim((string) config('google_analytics.property_id')),
            'period' => $this->periodDates($dailySeries['dates'] !== [] ? end($dailySeries['dates']) : null),
            'overview' => array_merge(
                $this->periodBlock($totals, null),
                ['actives' => $this->nDayActives($activesTotal[0]['m'] ?? null)],
            ),
            'apps' => $appsBlock,
            'web' => $webBlock,
            'platforms' => $this->platformRows($byPlatform),
            'daily' => $dailySeries,
            'countries' => $this->countries($insights['countries'] ?? []),
            'heatmap' => $this->heatmap($insights['heatmap'] ?? []),
            'top_screens' => $this->topPaths($insights['screens'] ?? []),
            'top_pages' => $this->topPaths($insights['pages'] ?? []),
            'channels' => $this->channels($insights['channels'] ?? []),
            'app_versions' => $this->appVersions($insights['versions'] ?? []),
            'new_vs_returning' => $this->newVsReturning($insights['new_vs_returning'] ?? []),
        ];
    }

    /**
     * "This week" vs "last week" — both complete 7-day windows.
     *
     * @return list<DateRange>
     */
    private function comparisonRanges(): array
    {
        $days = self::PERIOD_DAYS;

        return [
            $this->range("{$days}daysAgo", 'yesterday', 'current'),
            $this->range(($days * 2).'daysAgo', ($days + 1).'daysAgo', 'previous'),
        ];
    }

    /**
     * Sum period metrics per date range, optionally only for some platforms.
     * Multi-range reports carry the range name as an extra dimension.
     *
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @param  list<string>|null  $platforms  lower-case platform keys; null = rows have no platform dimension
     * @return array{current: array<string, int|float>, previous: array<string, int|float>}
     */
    private function periodBlock(array $rows, ?array $platforms): array
    {
        $acc = ['current' => array_fill(0, 6, 0.0), 'previous' => array_fill(0, 6, 0.0)];
        $durationWeight = ['current' => 0.0, 'previous' => 0.0];

        foreach ($rows as $row) {
            if ($platforms !== null && ! in_array(strtolower($row['d'][0] ?? ''), $platforms, true)) {
                continue;
            }
            $range = in_array('previous', $row['d'], true) ? 'previous' : 'current';
            foreach ([0, 1, 2, 3, 5] as $i) {
                $acc[$range][$i] += $row['m'][$i] ?? 0;
            }
            // Average duration is per session — weight it before combining platforms.
            $durationWeight[$range] += ($row['m'][4] ?? 0) * ($row['m'][2] ?? 0);
        }

        $shape = function (string $range) use ($acc, $durationWeight): array {
            $m = $acc[$range];

            return [
                'active_users' => (int) $m[0],
                'new_users' => (int) $m[1],
                'sessions' => (int) $m[2],
                'engaged_sessions' => (int) $m[3],
                'avg_session_duration_sec' => $m[2] > 0 ? round($durationWeight[$range] / $m[2], 1) : 0.0,
                'screen_page_views' => (int) $m[5],
            ];
        };

        return ['current' => $shape('current'), 'previous' => $shape('previous')];
    }

    /**
     * @param  list<array{d: list<string>, m: list<float>}>  $byPlatform
     * @param  list<array{d: list<string>, m: list<float>}>  $activesByPlatform
     * @param  list<string>  $platforms
     * @return array<string, mixed>
     */
    private function audienceBlock(array $byPlatform, array $activesByPlatform, array $platforms): array
    {
        $sum = [0.0, 0.0, 0.0];
        foreach ($activesByPlatform as $row) {
            if (in_array(strtolower($row['d'][0] ?? ''), $platforms, true)) {
                foreach ([0, 1, 2] as $i) {
                    $sum[$i] += $row['m'][$i] ?? 0;
                }
            }
        }

        return array_merge($this->nDayActives($sum), $this->periodBlock($byPlatform, $platforms));
    }

    /**
     * @param  list<float>|null  $metrics  [active1Day, active7Day, active28Day]
     * @return array{dau: int|null, wau: int|null, mau: int|null}
     */
    private function nDayActives(?array $metrics): array
    {
        return [
            'dau' => $metrics === null ? null : (int) ($metrics[0] ?? 0),
            'wau' => $metrics === null ? null : (int) ($metrics[1] ?? 0),
            'mau' => $metrics === null ? null : (int) ($metrics[2] ?? 0),
        ];
    }

    /**
     * @param  list<array{d: list<string>, m: list<float>}>  $byPlatform
     * @return list<array<string, mixed>>
     */
    private function platformRows(array $byPlatform): array
    {
        $out = [];
        foreach (['ios', 'android', 'web'] as $platform) {
            $block = $this->periodBlock($byPlatform, [$platform]);
            $out[] = [
                'platform' => $platform,
                'label' => $this->platformLabel($platform),
                'active_users_7d' => $block['current']['active_users'],
                'new_users_7d' => $block['current']['new_users'],
                'sessions_7d' => $block['current']['sessions'],
                'previous_active_users_7d' => $block['previous']['active_users'],
            ];
        }

        return $out;
    }

    /**
     * Zero-filled daily active users per platform, oldest first.
     *
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return array{dates: list<string>, ios: list<int>, android: list<int>, web: list<int>, new_users: list<int>}
     */
    private function dailySeries(array $rows): array
    {
        $byDate = [];
        $latest = null;
        foreach ($rows as $row) {
            $date = $this->isoDate($row['d'][0] ?? '');
            $platform = strtolower($row['d'][1] ?? '');
            if ($date === null) {
                continue;
            }
            $latest = max($latest ?? $date, $date);
            $byDate[$date][$platform] = (int) ($row['m'][0] ?? 0);
            $byDate[$date]['new'] = ($byDate[$date]['new'] ?? 0) + (int) ($row['m'][1] ?? 0);
        }

        // Anchor on GA's own last day (property timezone) when we have one.
        $end = $latest !== null ? Carbon::parse($latest) : Carbon::yesterday();
        $series = ['dates' => [], 'ios' => [], 'android' => [], 'web' => [], 'new_users' => []];
        for ($i = self::TREND_DAYS - 1; $i >= 0; $i--) {
            $date = $end->copy()->subDays($i)->toDateString();
            $series['dates'][] = $date;
            foreach (['ios', 'android', 'web'] as $platform) {
                $series[$platform][] = (int) ($byDate[$date][$platform] ?? 0);
            }
            $series['new_users'][] = (int) ($byDate[$date]['new'] ?? 0);
        }

        return $series;
    }

    /**
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return list<array{name: string, code: string|null, active_users: int}>
     */
    private function countries(array $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $name = $row['d'][0] ?? '';
            if ($name === '' || $name === '(not set)') {
                continue;
            }
            $code = strtoupper($row['d'][1] ?? '');
            $out[] = [
                'name' => $name,
                'code' => preg_match('/^[A-Z]{2}$/', $code) ? $code : null,
                'active_users' => (int) ($row['m'][0] ?? 0),
            ];
        }

        return array_slice($out, 0, 8);
    }

    /**
     * 7 × 24 grid of active users (rows Sun..Sat, columns hour 0..23, property timezone).
     *
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return array{days: list<string>, matrix: list<list<int>>}
     */
    private function heatmap(array $rows): array
    {
        if ($rows === []) {
            return ['days' => self::heatmapDayLabels(), 'matrix' => []];
        }

        $matrix = array_fill(0, 7, array_fill(0, 24, 0));
        foreach ($rows as $row) {
            $day = (int) ($row['d'][0] ?? -1);
            $hour = (int) ($row['d'][1] ?? -1);
            if ($day >= 0 && $day < 7 && $hour >= 0 && $hour < 24) {
                $matrix[$day][$hour] = (int) ($row['m'][0] ?? 0);
            }
        }

        return ['days' => self::heatmapDayLabels(), 'matrix' => $matrix];
    }

    /**
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return list<array{label: string, path: string, views: int}>
     */
    private function topPaths(array $rows): array
    {
        $counts = [];
        foreach ($rows as $row) {
            $raw = $row['d'][0] ?? '';
            $counts[$raw] = ($counts[$raw] ?? 0) + (int) ($row['m'][0] ?? 0);
        }

        return array_map(
            fn (array $r) => ['label' => $r['label'], 'path' => $r['path'], 'views' => $r['count']],
            ScreenNameFormatter::rollUp($counts, 6)
        );
    }

    /**
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return list<array{name: string, sessions: int}>
     */
    private function channels(array $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $name = $row['d'][0] ?? '';
            if ($name === '' || $name === '(not set)') {
                continue;
            }
            $out[] = ['name' => $name, 'sessions' => (int) ($row['m'][0] ?? 0)];
        }

        return $out;
    }

    /**
     * Top versions plus an "Older Versions" remainder; flags the newest build.
     *
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return list<array{version: string, active_users: int, latest: bool}>
     */
    private function appVersions(array $rows): array
    {
        $versions = [];
        foreach ($rows as $row) {
            $version = trim($row['d'][0] ?? '');
            if (! preg_match('/^\d+(\.\d+)*$/', $version)) {
                continue;
            }
            $versions[$version] = ($versions[$version] ?? 0) + (int) ($row['m'][0] ?? 0);
        }

        if ($versions === []) {
            return [];
        }

        $newest = array_reduce(
            array_keys($versions),
            fn (?string $carry, string $v) => $carry === null || version_compare($v, $carry, '>') ? $v : $carry
        );

        arsort($versions);
        $top = array_slice($versions, 0, 4, true);
        $rest = array_sum(array_diff_key($versions, $top));

        $out = [];
        foreach ($top as $version => $users) {
            $out[] = ['version' => (string) $version, 'active_users' => $users, 'latest' => (string) $version === $newest];
        }
        if ($rest > 0) {
            $out[] = ['version' => 'Older Versions', 'active_users' => $rest, 'latest' => false];
        }

        return $out;
    }

    /**
     * @param  list<array{d: list<string>, m: list<float>}>  $rows
     * @return array{new: int|null, returning: int|null}
     */
    private function newVsReturning(array $rows): array
    {
        $out = ['new' => null, 'returning' => null];
        foreach ($rows as $row) {
            $key = strtolower($row['d'][0] ?? '');
            if (array_key_exists($key, $out)) {
                $out[$key] = (int) ($row['m'][0] ?? 0);
            }
        }

        return $out;
    }

    // ---------------------------------------------------------------------
    // Realtime
    // ---------------------------------------------------------------------

    /**
     * @return array<string, mixed>
     */
    private function fetchRealtime(): array
    {
        $client = $this->makeClient();
        $property = $this->property();

        $request = fn (array $dims, array $metrics, int $limit = 0) => $client->runRealtimeReportAsync(
            (new RunRealtimeReportRequest)
                ->setProperty($property)
                ->setDimensions(array_map(fn (string $d) => new Dimension(['name' => $d]), $dims))
                ->setMetrics(array_map(fn (string $m) => new Metric(['name' => $m]), $metrics))
                ->setLimit($limit)
        );

        // All five in flight at once.
        $responses = Utils::all([
            'totals' => $request([], ['activeUsers', 'eventCount', 'screenPageViews']),
            'platform' => $request(['platform'], ['activeUsers']),
            'minutes' => $request(['minutesAgo'], ['activeUsers'], 30),
            'countries' => $request(['country', 'countryId'], ['activeUsers'], 10),
            'screens' => $request(['unifiedScreenName'], ['activeUsers'], 30),
        ])->wait();
        $realtime = array_map(fn (object $response) => $this->rows($response), $responses);

        $totals = $realtime['totals'][0]['m'] ?? [0, 0, 0];

        $platformCounts = [];
        foreach ($realtime['platform'] as $row) {
            $platformCounts[strtolower($row['d'][0] ?? '')] = (int) ($row['m'][0] ?? 0);
        }

        // Oldest minute first so the FE can draw it left → right.
        $perMinute = array_fill(0, 30, 0);
        foreach ($realtime['minutes'] as $row) {
            $ago = (int) ($row['d'][0] ?? -1);
            if ($ago >= 0 && $ago < 30) {
                $perMinute[29 - $ago] = (int) ($row['m'][0] ?? 0);
            }
        }

        $countries = [];
        foreach ($realtime['countries'] as $row) {
            $name = $row['d'][0] ?? '';
            if ($name === '' || $name === '(not set)') {
                continue;
            }
            $code = strtoupper($row['d'][1] ?? '');
            $countries[] = [
                'name' => $name,
                'code' => preg_match('/^[A-Z]{2}$/', $code) ? $code : null,
                'active_users' => (int) ($row['m'][0] ?? 0),
            ];
        }

        $screenCounts = [];
        foreach ($realtime['screens'] as $row) {
            $raw = $row['d'][0] ?? '';
            $screenCounts[$raw] = ($screenCounts[$raw] ?? 0) + (int) ($row['m'][0] ?? 0);
        }

        $byPlatform = [];
        foreach (['ios', 'android', 'web'] as $platform) {
            $byPlatform[] = [
                'platform' => $platform,
                'label' => $this->platformLabel($platform),
                'active_users' => $platformCounts[$platform] ?? 0,
            ];
        }

        return [
            'active_users' => (int) ($totals[0] ?? 0),
            'event_count' => (int) ($totals[1] ?? 0),
            'screen_page_views' => (int) ($totals[2] ?? 0),
            'apps_active_users' => ($platformCounts['ios'] ?? 0) + ($platformCounts['android'] ?? 0),
            'web_active_users' => $platformCounts['web'] ?? 0,
            'by_platform' => $byPlatform,
            'per_minute' => $perMinute,
            'countries' => array_slice($countries, 0, 5),
            'screens' => array_map(
                fn (array $r) => ['label' => $r['label'], 'path' => $r['path'], 'active_users' => $r['count']],
                ScreenNameFormatter::rollUp($screenCounts, 5)
            ),
        ];
    }

    // ---------------------------------------------------------------------
    // Data API plumbing
    // ---------------------------------------------------------------------

    /**
     * @param  list<string>  $dimensions
     * @param  list<string>  $metrics
     * @param  list<DateRange>  $ranges
     */
    private function report(
        array $dimensions,
        array $metrics,
        array $ranges,
        ?FilterExpression $filter = null,
        int $limit = 0,
        ?string $orderBy = null,
    ): RunReportRequest {
        $request = (new RunReportRequest)
            ->setDateRanges($ranges)
            ->setDimensions(array_map(fn (string $d) => new Dimension(['name' => $d]), $dimensions))
            ->setMetrics(array_map(fn (string $m) => new Metric(['name' => $m]), $metrics));

        if ($filter !== null) {
            $request->setDimensionFilter($filter);
        }
        if ($limit > 0) {
            $request->setLimit($limit);
        }
        if ($orderBy !== null) {
            $request->setOrderBys([
                new OrderBy(['metric' => new MetricOrderBy(['metric_name' => $orderBy]), 'desc' => true]),
            ]);
        }

        return $request;
    }

    private function range(string $start, string $end, ?string $name = null): DateRange
    {
        $range = new DateRange(['start_date' => $start, 'end_date' => $end]);
        if ($name !== null) {
            $range->setName($name);
        }

        return $range;
    }

    /**
     * Send core + insight reports concurrently (batches of 5, the API max).
     * A failing core batch throws; a failing insight batch is logged and its
     * reports come back as empty rows.
     *
     * @param  array<int|string, RunReportRequest>  $core
     * @param  array<int|string, RunReportRequest>  $insights
     * @return array{0: array<int|string, list<array{d: list<string>, m: list<float>}>>, 1: array<int|string, list<array{d: list<string>, m: list<float>}>>}
     */
    private function runReports(BetaAnalyticsDataClient $client, string $property, array $core, array $insights): array
    {
        $coreChunks = array_chunk($core, 5, true);
        $insightChunks = array_chunk($insights, 5, true);

        [$coreResponses, $insightResults] = Utils::all([
            Utils::all($this->dispatchBatches($client, $property, $coreChunks)),
            Utils::settle($this->dispatchBatches($client, $property, $insightChunks)),
        ])->wait();

        $coreRows = [];
        foreach ($coreChunks as $i => $chunk) {
            $coreRows += $this->unbatch($chunk, $coreResponses[$i]);
        }

        $insightRows = [];
        foreach ($insightChunks as $i => $chunk) {
            $result = $insightResults[$i];
            if (($result['state'] ?? null) === PromiseInterface::FULFILLED) {
                $insightRows += $this->unbatch($chunk, $result['value']);

                continue;
            }
            $reason = $result['reason'] ?? null;
            Log::warning('GA4 insight reports failed', [
                'reports' => array_keys($chunk),
                'message' => $reason instanceof Throwable ? $reason->getMessage() : (string) json_encode($reason),
            ]);
        }

        return [$coreRows, $insightRows];
    }

    /**
     * @param  list<array<int|string, RunReportRequest>>  $chunks
     * @return list<PromiseInterface>
     */
    private function dispatchBatches(BetaAnalyticsDataClient $client, string $property, array $chunks): array
    {
        return array_map(
            fn (array $chunk) => $client->batchRunReportsAsync(
                (new BatchRunReportsRequest)->setProperty($property)->setRequests(array_values($chunk))
            ),
            $chunks
        );
    }

    /**
     * Map a batch response's reports back onto the request keys.
     *
     * @param  array<int|string, RunReportRequest>  $chunk
     * @return array<int|string, list<array{d: list<string>, m: list<float>}>>
     */
    private function unbatch(array $chunk, object $response): array
    {
        $keys = array_keys($chunk);
        $out = [];
        foreach ($response->getReports() as $i => $report) {
            $out[$keys[$i]] = $this->rows($report);
        }

        return $out;
    }

    /**
     * Flatten a report/realtime response into plain arrays.
     *
     * @return list<array{d: list<string>, m: list<float>}>
     */
    private function rows(object $response): array
    {
        $out = [];
        foreach ($response->getRows() as $row) {
            $dims = [];
            foreach ($row->getDimensionValues() as $value) {
                $dims[] = (string) $value->getValue();
            }
            $metrics = [];
            foreach ($row->getMetricValues() as $value) {
                $metrics[] = (float) $value->getValue();
            }
            $out[] = ['d' => $dims, 'm' => $metrics];
        }

        return $out;
    }

    private function isoDate(string $raw): ?string
    {
        return preg_match('/^(\d{4})(\d{2})(\d{2})$/', $raw, $m) ? "{$m[1]}-{$m[2]}-{$m[3]}" : null;
    }

    private function property(): string
    {
        return 'properties/'.trim((string) config('google_analytics.property_id'));
    }

    /** @param list<string> $values */
    private function platformInListFilter(array $values): FilterExpression
    {
        return (new FilterExpression)->setFilter(
            (new Filter)
                ->setFieldName('platform')
                ->setInListFilter((new InListFilter)->setValues($values))
        );
    }

    private function platformEqualsFilter(string $value): FilterExpression
    {
        return (new FilterExpression)->setFilter(
            (new Filter)
                ->setFieldName('platform')
                ->setStringFilter(
                    (new StringFilter)
                        ->setMatchType(StringFilter\MatchType::EXACT)
                        ->setValue($value)
                        ->setCaseSensitive(false)
                )
        );
    }

    private function platformLabel(string $platform): string
    {
        return match (strtolower($platform)) {
            'ios' => 'iOS',
            'android' => 'Android',
            'web' => 'Web',
            default => $platform !== '' ? ucfirst($platform) : 'Unknown',
        };
    }

    private function makeClient(): BetaAnalyticsDataClient
    {
        $json = $this->credentialsJson();
        if ($json === null) {
            throw new \RuntimeException('GA4 credentials are not configured.');
        }

        $key = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $credentials = new ServiceAccountCredentials('https://www.googleapis.com/auth/analytics.readonly', $key);

        // Reuse the OAuth access token across requests (valid ~1h). Without
        // this every cold dashboard load pays an extra token round trip.
        $tokenCache = new FetchAuthTokenCache(
            $credentials,
            ['lifetime' => 3000, 'prefix' => 'ga4_'],
            new FileSystemCacheItemPool(storage_path('framework/cache/google-auth')),
        );

        return new BetaAnalyticsDataClient(['credentials' => $tokenCache]);
    }

    private function credentialsJson(): ?string
    {
        $inline = trim((string) config('google_analytics.credentials_json'));
        if ($inline !== '') {
            return $inline;
        }

        $path = trim((string) config('google_analytics.credentials_path'));
        if ($path === '' || ! is_readable($path)) {
            return null;
        }

        $contents = file_get_contents($path);

        return $contents === false || trim($contents) === '' ? null : $contents;
    }
}
