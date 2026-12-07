<?php

namespace App\Services\Analytics;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Zone HTTP analytics for the Analytics admin dashboard.
 *
 * Legacy REST `/zones/{id}/analytics/dashboard` is sunset; this uses the
 * GraphQL Analytics API. One query pulls 48 hourly groups so the dashboard can
 * show the last 24h hour by hour *and* compare it with the 24h before.
 * Country / status-code maps ride along in the same query.
 *
 * Fallbacks, in order: rich hourly query → plain hourly totals → daily
 * rollups (some plans reject 1h nodes or the map fields).
 *
 * @see https://developers.cloudflare.com/analytics/graphql-api/
 */
class CloudflareAnalyticsService
{
    private const CACHE_KEY = 'admin.analytics.cloudflare.summary.v3';

    /**
     * @return array<string, mixed>
     */
    public function summary(): array
    {
        $token = trim((string) config('cloudflare.api_token'));
        $zoneId = trim((string) config('cloudflare.zone_id'));

        if ($token === '' || $zoneId === '') {
            return $this->empty(configured: false);
        }

        $ttl = max(60, (int) config('cloudflare.cache_ttl', 600));

        try {
            return Cache::remember(self::CACHE_KEY, $ttl, fn () => $this->fetchSummary($token, $zoneId));
        } catch (Throwable $e) {
            Log::warning('Cloudflare analytics summary failed', ['message' => $e->getMessage()]);

            return $this->empty(configured: true);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function empty(bool $configured): array
    {
        return [
            'configured' => $configured,
            'requests_24h' => null,
            'cached_requests_24h' => null,
            'bandwidth_bytes_24h' => null,
            'cached_bytes_24h' => null,
            'cache_hit_percent' => null,
            'threats_24h' => null,
            'previous' => null,
            'hourly' => ['hours' => [], 'requests' => [], 'cached' => [], 'bytes' => []],
            'countries' => [],
            'status' => null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function fetchSummary(string $token, string $zoneId): array
    {
        $base = rtrim((string) config('cloudflare.api_base'), '/');

        $rich = $this->fetchRich($token, $zoneId, $base);
        if ($rich !== null) {
            return $rich;
        }

        $totals = $this->fetchHourlyTotals($token, $zoneId, $base)
            ?? $this->fetchDailyTotals($token, $zoneId, $base);

        if ($totals === null) {
            return $this->empty(configured: true);
        }

        return array_merge($this->empty(configured: true), $this->totalsPayload($totals));
    }

    /**
     * @param  array{requests: int, cachedRequests: int, bytes: int, cachedBytes?: int, threats: int}  $totals
     * @return array<string, int|float>
     */
    private function totalsPayload(array $totals): array
    {
        $requests = (int) $totals['requests'];
        $cached = (int) $totals['cachedRequests'];

        return [
            'requests_24h' => $requests,
            'cached_requests_24h' => $cached,
            'bandwidth_bytes_24h' => (int) $totals['bytes'],
            'cached_bytes_24h' => (int) ($totals['cachedBytes'] ?? 0),
            'cache_hit_percent' => $requests > 0 ? round(($cached / $requests) * 100, 1) : 0.0,
            'threats_24h' => (int) $totals['threats'],
        ];
    }

    /**
     * 48 hourly groups → last-24h totals, previous-24h totals, hourly series,
     * top countries and a status-class breakdown.
     *
     * @return array<string, mixed>|null
     */
    private function fetchRich(string $token, string $zoneId, string $base): ?array
    {
        $now = Carbon::now('UTC');
        $currentStart = $now->copy()->subDay()->startOfHour()->addHour();
        $previousStart = $currentStart->copy()->subDay();

        $query = <<<'GRAPHQL'
query ZoneHttpHourlyRich($zoneTag: String!, $since: Time!, $until: Time!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequests1hGroups(
        limit: 50
        orderBy: [datetime_ASC]
        filter: { datetime_geq: $since, datetime_lt: $until }
      ) {
        dimensions { datetime }
        sum {
          requests
          cachedRequests
          bytes
          cachedBytes
          threats
          countryMap { clientCountryName requests }
          responseStatusMap { edgeResponseStatus requests }
        }
      }
    }
  }
}
GRAPHQL;

        $data = $this->graphql($token, $base, $query, [
            'zoneTag' => $zoneId,
            'since' => $previousStart->toIso8601String(),
            'until' => $now->toIso8601String(),
        ]);

        $groups = data_get($data, 'viewer.zones.0.httpRequests1hGroups');
        if (! is_array($groups)) {
            return null;
        }

        // 24 hourly slots for the current window, oldest first (UTC ISO hours).
        $slots = [];
        for ($i = 0; $i < 24; $i++) {
            $slots[$currentStart->copy()->addHours($i)->format('Y-m-d\TH:00:00\Z')] = ['requests' => 0, 'cached' => 0, 'bytes' => 0];
        }

        $current = [];
        $previous = [];
        $countries = [];
        $status = ['success' => 0, 'redirect' => 0, 'client_error' => 0, 'server_error' => 0];

        foreach ($groups as $group) {
            $datetime = data_get($group, 'dimensions.datetime');
            $at = is_string($datetime) ? Carbon::parse($datetime)->utc() : null;
            // A group without a timestamp can only be a total — count it as current.
            $isCurrent = $at === null || $at->gte($currentStart);
            $sum = $group['sum'] ?? [];

            if (! $isCurrent) {
                $previous[] = $group;

                continue;
            }

            $current[] = $group;

            if ($at !== null) {
                $key = $at->format('Y-m-d\TH:00:00\Z');
                if (isset($slots[$key])) {
                    $slots[$key]['requests'] += (int) ($sum['requests'] ?? 0);
                    $slots[$key]['cached'] += (int) ($sum['cachedRequests'] ?? 0);
                    $slots[$key]['bytes'] += (int) ($sum['bytes'] ?? 0);
                }
            }

            foreach ($sum['countryMap'] ?? [] as $row) {
                $code = strtoupper((string) ($row['clientCountryName'] ?? ''));
                if (preg_match('/^[A-Z]{2}$/', $code) && $code !== 'XX' && $code !== 'T1') {
                    $countries[$code] = ($countries[$code] ?? 0) + (int) ($row['requests'] ?? 0);
                }
            }

            foreach ($sum['responseStatusMap'] ?? [] as $row) {
                $code = (int) ($row['edgeResponseStatus'] ?? 0);
                $bucket = match (true) {
                    $code >= 500 => 'server_error',
                    $code >= 400 => 'client_error',
                    $code >= 300 => 'redirect',
                    $code >= 100 => 'success',
                    default => null,
                };
                if ($bucket !== null) {
                    $status[$bucket] += (int) ($row['requests'] ?? 0);
                }
            }
        }

        arsort($countries);
        $topCountries = [];
        foreach (array_slice($countries, 0, 6, true) as $code => $requests) {
            $topCountries[] = ['code' => (string) $code, 'requests' => $requests];
        }

        $previousTotals = $previous === [] ? null : $this->sumGroups($previous);

        return array_merge(
            $this->empty(configured: true),
            $this->totalsPayload($this->sumGroups($current)),
            [
                'previous' => $previousTotals === null ? null : [
                    'requests' => $previousTotals['requests'],
                    'bandwidth_bytes' => $previousTotals['bytes'],
                    'threats' => $previousTotals['threats'],
                ],
                'hourly' => [
                    'hours' => array_keys($slots),
                    'requests' => array_column($slots, 'requests'),
                    'cached' => array_column($slots, 'cached'),
                    'bytes' => array_column($slots, 'bytes'),
                ],
                'countries' => $topCountries,
                'status' => array_sum($status) > 0 ? $status : null,
            ],
        );
    }

    /**
     * Plain hourly totals for plans that reject the map fields.
     *
     * @return array{requests: int, cachedRequests: int, bytes: int, cachedBytes: int, threats: int}|null
     */
    private function fetchHourlyTotals(string $token, string $zoneId, string $base): ?array
    {
        $query = <<<'GRAPHQL'
query ZoneHttpHourly($zoneTag: String!, $since: Time!, $until: Time!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequests1hGroups(
        limit: 48
        filter: { datetime_geq: $since, datetime_lt: $until }
      ) {
        sum { requests cachedRequests bytes cachedBytes threats }
      }
    }
  }
}
GRAPHQL;

        $data = $this->graphql($token, $base, $query, [
            'zoneTag' => $zoneId,
            'since' => now()->subDay()->startOfHour()->toIso8601String(),
            'until' => now()->toIso8601String(),
        ]);

        $groups = data_get($data, 'viewer.zones.0.httpRequests1hGroups');

        return is_array($groups) ? $this->sumGroups($groups) : null;
    }

    /**
     * Last resort: today's + yesterday's daily rollups (covers ~24–48h).
     *
     * @return array{requests: int, cachedRequests: int, bytes: int, cachedBytes: int, threats: int}|null
     */
    private function fetchDailyTotals(string $token, string $zoneId, string $base): ?array
    {
        $query = <<<'GRAPHQL'
query ZoneHttpDaily($zoneTag: String!, $since: Date!, $until: Date!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequests1dGroups(
        limit: 3
        filter: { date_geq: $since, date_lt: $until }
      ) {
        sum { requests cachedRequests bytes cachedBytes threats }
      }
    }
  }
}
GRAPHQL;

        $data = $this->graphql($token, $base, $query, [
            'zoneTag' => $zoneId,
            'since' => now()->subDay()->toDateString(),
            'until' => now()->addDay()->toDateString(),
        ]);

        $groups = data_get($data, 'viewer.zones.0.httpRequests1dGroups');

        return is_array($groups) ? $this->sumGroups($groups) : null;
    }

    /**
     * @param  list<array{sum?: array<string, mixed>}>  $groups
     * @return array{requests: int, cachedRequests: int, bytes: int, cachedBytes: int, threats: int}
     */
    private function sumGroups(array $groups): array
    {
        $totals = ['requests' => 0, 'cachedRequests' => 0, 'bytes' => 0, 'cachedBytes' => 0, 'threats' => 0];

        foreach ($groups as $group) {
            $sum = $group['sum'] ?? [];
            foreach (array_keys($totals) as $field) {
                $totals[$field] += (int) ($sum[$field] ?? 0);
            }
        }

        return $totals;
    }

    /**
     * @param  array<string, mixed>  $variables
     * @return array<string, mixed>|null
     */
    private function graphql(string $token, string $base, string $query, array $variables): ?array
    {
        $response = Http::withToken($token)
            ->acceptJson()
            ->timeout(20)
            ->post("{$base}/graphql", [
                'query' => $query,
                'variables' => $variables,
            ]);

        if (! $response->successful()) {
            Log::warning('Cloudflare GraphQL HTTP error', [
                'status' => $response->status(),
                'body' => mb_substr($response->body(), 0, 500),
            ]);

            return null;
        }

        $errors = $response->json('errors');
        if (is_array($errors) && $errors !== []) {
            // Some plans reject 1h nodes or map fields; the caller falls back.
            Log::warning('Cloudflare GraphQL errors', ['errors' => $errors]);

            return null;
        }

        $data = $response->json('data');

        return is_array($data) ? $data : null;
    }
}
