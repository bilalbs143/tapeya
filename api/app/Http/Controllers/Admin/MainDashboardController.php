<?php

namespace App\Http\Controllers\Admin;

use App\Enums\User\ActivePlatformEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Models\Highlight;
use App\Models\LiveStream;
use App\Models\PostReport;
use App\Models\SupportMessage;
use App\Models\User;
use App\Models\UserReport;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Platform pulse for the main admin dashboard (users, streams, highlights, moderation).
 * External traffic + quotas live on AnalyticsDashboardController.
 */
class MainDashboardController extends Controller
{
    use BaseControllerTrait;

    public function __invoke(): JsonResponse
    {
        return $this->success(
            Cache::remember('admin.main-dashboard-stats', 60, fn () => $this->buildDashboardPayload())
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function buildDashboardPayload(): array
    {
        $now = Carbon::now();
        $sixMonths = $now->copy()->subMonths(5)->startOfMonth();
        $thirtyAgo = $now->copy()->subDays(29)->startOfDay();

        // ── Users ─────────────────────────────────────────────────────────────
        $appUsersTotal = (int) DB::table('users')->where('type', 'user')->count();
        $appUsersNew7d = (int) DB::table('users')
            ->where('type', 'user')
            ->where('created_at', '>=', $now->copy()->subDays(7))
            ->count();

        $platformCountsRaw = DB::table('users')
            ->where('type', 'user')
            ->whereNotNull('active_platform')
            ->selectRaw('active_platform, COUNT(*) as cnt')
            ->groupBy('active_platform')
            ->pluck('cnt', 'active_platform')
            ->all();

        $usersWithPlatformTotal = array_sum(array_map('intval', $platformCountsRaw));
        $usersUntrackedTotal = max(0, $appUsersTotal - $usersWithPlatformTotal);

        $usersByActivePlatform = array_map(
            fn (ActivePlatformEnum $platform) => [
                'platform' => $platform->value,
                'label' => $platform->label(),
                'count' => $platform === ActivePlatformEnum::UNTRACKED
                    ? $usersUntrackedTotal
                    : (int) ($platformCountsRaw[$platform->value] ?? 0),
            ],
            ActivePlatformEnum::cases(),
        );

        $growthRaw = DB::table('users')
            ->where('type', 'user')
            ->where('users.created_at', '>=', $sixMonths)
            ->selectRaw("TO_CHAR(users.created_at, 'YYYY-MM') as month, COUNT(*) as cnt")
            ->groupBy('month')
            ->orderBy('month')
            ->get()
            ->keyBy('month');

        $growthLabels = [];
        $growthCounts = [];
        for ($i = 5; $i >= 0; $i--) {
            $key = $now->copy()->subMonths($i)->format('Y-m');
            $growthLabels[] = $now->copy()->subMonths($i)->format('M');
            $growthCounts[] = (int) ($growthRaw->get($key)?->cnt ?? 0);
        }

        $growth30dRaw = DB::table('users')
            ->where('type', 'user')
            ->where('created_at', '>=', $thirtyAgo)
            ->selectRaw('DATE(created_at) as date, COUNT(*) as cnt')
            ->groupBy('date')
            ->orderBy('date')
            ->get()
            ->keyBy('date');

        $growth30dDates = [];
        $growth30dCounts = [];
        for ($i = 29; $i >= 0; $i--) {
            $d = $now->copy()->subDays($i)->format('Y-m-d');
            $growth30dDates[] = $d;
            $growth30dCounts[] = (int) ($growth30dRaw->get($d)?->cnt ?? 0);
        }

        $recentUsers = User::query()
            ->user()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(8)
            ->get(['id', 'name', 'nickname', 'active_platform', 'created_at'])
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'nickname' => $u->nickname,
                'active_platform' => $u->active_platform instanceof \BackedEnum
                    ? $u->active_platform->value
                    : $u->active_platform,
                'created_at' => $u->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        // ── Live streams ──────────────────────────────────────────────────────
        $liveStreamsTotal = LiveStream::query()->count();
        $liveStreamsOnAir = LiveStream::query()->whereIn('status', ['live', 'starting'])->count();

        $liveStreamsRecent = LiveStream::query()
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(6)
            ->get(['id', 'title', 'provider', 'status', 'updated_at'])
            ->map(fn (LiveStream $s) => [
                'id' => $s->id,
                'title' => $s->title,
                'provider' => $s->provider,
                'status' => $s->status,
                'updated_at' => $s->updated_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        // ── Highlights ────────────────────────────────────────────────────────
        $highlightsTotal = Highlight::query()->count();
        $highlightsPublished = Highlight::query()->where('is_active', true)->count();

        $highlightsRecent = Highlight::query()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(6)
            ->get(['id', 'title', 'views_count', 'created_at'])
            ->map(fn (Highlight $h) => [
                'id' => $h->id,
                'title' => $h->title,
                'views_count' => (int) $h->views_count,
                'created_at' => $h->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        // ── Moderation / support ──────────────────────────────────────────────
        $postReportsOpen = PostReport::query()->where('status', 'open')->count();
        $userReportsOpen = UserReport::query()->where('status', 'open')->count();
        $supportOpen = SupportMessage::query()->whereIn('status', ['open', 'in_progress'])->count();

        return [
            // Users
            'app_users_total' => $appUsersTotal,
            'app_users_new_7d' => $appUsersNew7d,
            'users_by_active_platform' => $usersByActivePlatform,
            'users_with_platform_total' => $usersWithPlatformTotal,
            'user_growth_labels' => $growthLabels,
            'user_growth_counts' => $growthCounts,
            'user_growth_30d_dates' => $growth30dDates,
            'user_growth_30d_counts' => $growth30dCounts,
            'recent_users' => $recentUsers,

            // Live streams
            'live_streams_total' => $liveStreamsTotal,
            'live_streams_on_air' => $liveStreamsOnAir,
            'live_streams_recent' => $liveStreamsRecent,

            // Highlights
            'highlights_total' => $highlightsTotal,
            'highlights_published' => $highlightsPublished,
            'highlights_recent' => $highlightsRecent,

            // Moderation / support
            'post_reports_open' => $postReportsOpen,
            'user_reports_open' => $userReportsOpen,
            'support_open' => $supportOpen,
        ];
    }
}
