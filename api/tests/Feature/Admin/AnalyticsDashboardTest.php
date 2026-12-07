<?php

namespace Tests\Feature\Admin;

use App\Enums\User\AdminRoleEnum;
use App\Enums\User\RoleGuardEnum;
use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\Role;
use App\Models\User;
use App\Streaming\Support\YouTubeQuotaTracker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AnalyticsDashboardTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/admin/analytics-dashboard-stats';

    protected function setUp(): void
    {
        parent::setUp();
        Cache::forget('admin.analytics-dashboard-stats');
        Cache::forget('admin.analytics.cloudflare.summary');
        Cache::forget('admin.analytics.ga4.summary');
        Cache::forget('admin.analytics.ga4.summary.v2');
        Cache::forget('admin.analytics.ga4.summary.v3');
        Cache::forget('admin.analytics.ga4.summary.v4');
        Cache::forget('admin.analytics.ga4.realtime.v2');
        Cache::forget('admin.analytics.ga4.realtime.backoff');
        Cache::forget('admin.analytics.cloudflare.summary.v3');
        Cache::forget('youtube_api_quota:'.now()->toDateString());
    }

    private function admin(): User
    {
        return User::factory()->create([
            'type' => UserTypeEnum::ADMINISTRATOR,
            'status' => UserStatusEnum::ACTIVE,
        ]);
    }

    private function broadcastStaff(): User
    {
        $role = Role::query()->firstOrCreate(
            ['slug' => AdminRoleEnum::BROADCASTER->value, 'guard' => RoleGuardEnum::ADMIN->value],
            ['name' => 'Broadcast Operator']
        );
        $operator = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
        ]);
        $operator->roles()->syncWithoutDetaching([$role->id]);

        return $operator;
    }

    public function test_broadcast_staff_forbidden_from_analytics_dashboard(): void
    {
        $this->actingAs($this->broadcastStaff(), 'api')->getJson(self::URL)->assertForbidden();
    }

    public function test_admin_can_load_analytics_dashboard_stats(): void
    {
        YouTubeQuotaTracker::record(250);

        $response = $this->actingAs($this->admin(), 'api')->getJson(self::URL);

        $response->assertOk()
            ->assertJsonStructure(['data' => [
                'generated_at',
                'cloudflare' => [
                    'configured',
                    'requests_24h',
                    'cached_requests_24h',
                    'bandwidth_bytes_24h',
                    'cached_bytes_24h',
                    'cache_hit_percent',
                    'threats_24h',
                    'previous',
                    'hourly' => ['hours', 'requests', 'cached', 'bytes'],
                    'countries',
                    'status',
                ],
                'google_analytics' => [
                    'configured',
                    'property_id',
                    'period' => ['days', 'current_start', 'current_end', 'previous_start', 'previous_end'],
                    'overview' => ['current', 'previous', 'actives' => ['dau', 'wau', 'mau']],
                    'apps' => ['dau', 'wau', 'mau', 'current', 'previous'],
                    'web' => ['dau', 'wau', 'mau', 'current', 'previous', 'host', 'stream_id'],
                    'platforms',
                    'daily' => ['dates', 'ios', 'android', 'web', 'new_users'],
                    'countries',
                    'heatmap' => ['days', 'matrix'],
                    'top_screens',
                    'top_pages',
                    'channels',
                    'app_versions',
                    'new_vs_returning' => ['new', 'returning'],
                    'realtime' => [
                        'active_users',
                        'event_count',
                        'screen_page_views',
                        'apps_active_users',
                        'web_active_users',
                        'by_platform',
                        'per_minute',
                        'countries',
                        'screens',
                    ],
                ],
                'youtube_quota' => [
                    'used',
                    'budget',
                    'percent_used',
                    'alert_threshold_percent',
                    'resets_at',
                ],
            ]])
            ->assertJsonMissingPath('data.push_quota');

        $data = $response->json('data');
        $this->assertFalse($data['cloudflare']['configured']);
        $this->assertFalse($data['google_analytics']['configured']);
        $this->assertNull($data['google_analytics']['realtime']['active_users']);
        $this->assertSame(250, $data['youtube_quota']['used']);
        $this->assertGreaterThan(0, $data['youtube_quota']['budget']);
    }

    public function test_analytics_dashboard_includes_cloudflare_when_configured(): void
    {
        config([
            'cloudflare.api_token' => 'test-cf-token',
            'cloudflare.zone_id' => 'zone-test-id',
            'cloudflare.api_base' => 'https://api.cloudflare.com/client/v4',
        ]);

        Http::fake([
            'api.cloudflare.com/client/v4/graphql' => Http::response([
                'data' => [
                    'viewer' => [
                        'zones' => [[
                            'httpRequests1hGroups' => [[
                                'sum' => [
                                    'requests' => 1000,
                                    'cachedRequests' => 750,
                                    'bytes' => 5_000_000,
                                    'threats' => 12,
                                ],
                            ]],
                        ]],
                    ],
                ],
                'errors' => null,
            ], 200),
        ]);

        $response = $this->actingAs($this->admin(), 'api')->getJson(self::URL);
        $response->assertOk();
        $cf = $response->json('data.cloudflare');
        $this->assertTrue($cf['configured']);
        $this->assertSame(1000, $cf['requests_24h']);
        $this->assertSame(5_000_000, $cf['bandwidth_bytes_24h']);
        $this->assertEqualsWithDelta(75.0, (float) $cf['cache_hit_percent'], 0.01);
        $this->assertSame(12, $cf['threats_24h']);
    }

    public function test_cloudflare_hourly_groups_split_into_current_and_previous_day(): void
    {
        config([
            'cloudflare.api_token' => 'test-cf-token',
            'cloudflare.zone_id' => 'zone-test-id',
            'cloudflare.api_base' => 'https://api.cloudflare.com/client/v4',
        ]);

        $this->travelTo(now('UTC')->setTime(12, 30));
        $hour = fn (int $hoursAgo) => now('UTC')->startOfHour()->subHours($hoursAgo)->format('Y-m-d\TH:00:00\Z');

        Http::fake([
            'api.cloudflare.com/client/v4/graphql' => Http::response([
                'data' => ['viewer' => ['zones' => [[
                    'httpRequests1hGroups' => [
                        [
                            // Yesterday-ish: previous 24h window.
                            'dimensions' => ['datetime' => $hour(30)],
                            'sum' => ['requests' => 400, 'cachedRequests' => 100, 'bytes' => 4_000, 'cachedBytes' => 1_000, 'threats' => 3],
                        ],
                        [
                            'dimensions' => ['datetime' => $hour(2)],
                            'sum' => [
                                'requests' => 300, 'cachedRequests' => 240, 'bytes' => 3_000, 'cachedBytes' => 2_000, 'threats' => 1,
                                'countryMap' => [
                                    ['clientCountryName' => 'PK', 'requests' => 200],
                                    ['clientCountryName' => 'XX', 'requests' => 50],
                                ],
                                'responseStatusMap' => [
                                    ['edgeResponseStatus' => 200, 'requests' => 280],
                                    ['edgeResponseStatus' => 404, 'requests' => 15],
                                    ['edgeResponseStatus' => 502, 'requests' => 5],
                                ],
                            ],
                        ],
                        [
                            'dimensions' => ['datetime' => $hour(0)],
                            'sum' => [
                                'requests' => 100, 'cachedRequests' => 60, 'bytes' => 1_000, 'cachedBytes' => 500, 'threats' => 0,
                                'countryMap' => [['clientCountryName' => 'BD', 'requests' => 90]],
                            ],
                        ],
                    ],
                ]]]],
                'errors' => null,
            ], 200),
        ]);

        $cf = $this->actingAs($this->admin(), 'api')->getJson(self::URL)->assertOk()->json('data.cloudflare');

        $this->assertSame(400, $cf['requests_24h']);
        $this->assertSame(300, $cf['cached_requests_24h']);
        $this->assertEqualsWithDelta(75.0, (float) $cf['cache_hit_percent'], 0.01);
        $this->assertSame(['requests' => 400, 'bandwidth_bytes' => 4_000, 'threats' => 3], $cf['previous']);

        $this->assertCount(24, $cf['hourly']['hours']);
        $this->assertSame($hour(0), end($cf['hourly']['hours']));
        $this->assertSame(100, $cf['hourly']['requests'][23]);
        $this->assertSame(300, $cf['hourly']['requests'][21]);
        $this->assertSame(0, array_sum(array_slice($cf['hourly']['requests'], 0, 21)));

        // Unknown country (XX) is dropped; largest first.
        $this->assertSame([['code' => 'PK', 'requests' => 200], ['code' => 'BD', 'requests' => 90]], $cf['countries']);
        $this->assertSame(['success' => 280, 'redirect' => 0, 'client_error' => 15, 'server_error' => 5], $cf['status']);
    }
}
