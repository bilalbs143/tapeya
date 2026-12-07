<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Services\Analytics\CloudflareAnalyticsService;
use App\Services\Analytics\GoogleAnalyticsService;
use App\Settings\StreamingSettings;
use App\Streaming\Support\YouTubeQuotaTracker;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * External traffic + YouTube API quota for the Analytics admin dashboard.
 *
 * The whole payload is cached briefly (the realtime block is the freshest
 * part, ~30s); GA history and Cloudflare cache longer inside their services.
 */
class AnalyticsDashboardController extends Controller
{
    use BaseControllerTrait;

    public function __construct(
        private readonly CloudflareAnalyticsService $cloudflareAnalytics,
        private readonly GoogleAnalyticsService $googleAnalytics,
        private readonly StreamingSettings $streamingSettings,
    ) {}

    public function __invoke(): JsonResponse
    {
        return $this->success(
            Cache::remember('admin.analytics-dashboard-stats', 30, fn () => $this->buildPayload())
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function buildPayload(): array
    {
        $ytBudget = max(0, (int) $this->streamingSettings->dailyYoutubeQuotaBudget);
        $ytUsed = YouTubeQuotaTracker::todayUsage();
        $ytPercent = $ytBudget > 0 ? round(($ytUsed / $ytBudget) * 100, 1) : 0.0;

        return [
            'generated_at' => now()->toIso8601String(),
            'cloudflare' => $this->cloudflareAnalytics->summary(),
            'google_analytics' => $this->googleAnalytics->summary(),
            'youtube_quota' => [
                'used' => $ytUsed,
                'budget' => $ytBudget,
                'percent_used' => $ytPercent,
                'alert_threshold_percent' => (int) $this->streamingSettings->quotaAlertThresholdPercent,
                // Google resets Data API quota at midnight Pacific time.
                'resets_at' => Carbon::now('America/Los_Angeles')->addDay()->startOfDay()->utc()->toIso8601String(),
            ],
        ];
    }
}
