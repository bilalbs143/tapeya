<?php

namespace Tests\Feature\Admin;

use App\Enums\Event\MatchKindEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Enums\Highlight\HighlightVideoSourceEnum;
use App\Enums\Support\SupportMessageStatusEnum;
use App\Enums\User\AdminRoleEnum;
use App\Enums\User\RoleGuardEnum;
use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\Highlight;
use App\Models\LiveStream;
use App\Models\Role;
use App\Models\SupportMessage;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\Support\QuickMatch\CreatesQuickMatch;
use Tests\TestCase;

class DashboardStatsTest extends TestCase
{
    use CreatesQuickMatch;
    use RefreshDatabase;

    private const MAIN_URL = '/api/v1/admin/dashboard-stats';

    private const CRICKET_URL = '/api/v1/admin/cricket/dashboard-stats';

    protected function setUp(): void
    {
        parent::setUp();
        Cache::forget('admin.main-dashboard-stats');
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

    private function createTournamentMatch(User $organizer, array $matchAttrs = []): TournamentMatch
    {
        $tournament = Tournament::create([
            'organizer_id' => $organizer->id,
            'tournament_name' => 'Dhaka Premier League',
            'short_name' => 'DPL',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Mirpur',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addDays(14)->toDateString(),
            'number_of_teams' => 2,
            'city' => 'Dhaka',
        ]);

        $home = Team::create([
            'name' => 'Abahani',
            'code' => 'ABA'.uniqid(),
            'user_id' => $organizer->id,
            'created_by' => $organizer->id,
        ]);
        $away = Team::create([
            'name' => 'Mohammedan',
            'code' => 'MOH'.uniqid(),
            'user_id' => $organizer->id,
            'created_by' => $organizer->id,
        ]);

        return TournamentMatch::create(array_merge([
            'kind' => MatchKindEnum::TOURNAMENT,
            'tournament_id' => $tournament->id,
            'home_team_id' => $home->id,
            'away_team_id' => $away->id,
            'match_date' => now()->toDateString(),
            'match_time' => '15:00:00',
            'venue_name' => 'Mirpur',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => MatchStatusEnum::SCHEDULED->value,
        ], $matchAttrs));
    }

    public function test_broadcast_staff_forbidden_from_main_and_cricket_dashboard_stats(): void
    {
        $staff = $this->broadcastStaff();

        $this->actingAs($staff, 'api')->getJson(self::MAIN_URL)->assertForbidden();
        $this->actingAs($staff, 'api')->getJson(self::CRICKET_URL)->assertForbidden();
    }

    public function test_admin_can_load_main_dashboard_stats(): void
    {
        $admin = $this->admin();

        $appUser = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
        ]);

        Highlight::create([
            'title' => 'Published highlight',
            'video_source' => HighlightVideoSourceEnum::YOUTUBE,
            'video' => 'https://www.youtube.com/embed/abc123',
            'is_active' => true,
            'views_count' => 5,
        ]);
        Highlight::create([
            'title' => 'Draft highlight',
            'video_source' => HighlightVideoSourceEnum::YOUTUBE,
            'video' => 'https://www.youtube.com/embed/def456',
            'is_active' => false,
        ]);

        SupportMessage::create([
            'user_id' => $appUser->id,
            'name' => 'Ali',
            'message' => 'Need help',
            'status' => SupportMessageStatusEnum::OPEN,
        ]);
        SupportMessage::create([
            'user_id' => $appUser->id,
            'name' => 'Ali',
            'message' => 'Resolved one',
            'status' => SupportMessageStatusEnum::RESOLVED,
        ]);

        LiveStream::create(['title' => 'On air', 'status' => 'live', 'provider' => 'external', 'created_by' => $admin->id]);
        LiveStream::create(['title' => 'Over', 'status' => 'ended', 'provider' => 'external', 'created_by' => $admin->id]);

        $response = $this->actingAs($admin, 'api')->getJson(self::MAIN_URL);

        $response->assertOk()
            ->assertJsonStructure(['data' => [
                'app_users_total',
                'app_users_new_7d',
                'users_by_active_platform',
                'users_with_platform_total',
                'user_growth_labels',
                'user_growth_counts',
                'user_growth_30d_dates',
                'user_growth_30d_counts',
                'recent_users',
                'live_streams_total',
                'live_streams_on_air',
                'live_streams_recent',
                'highlights_total',
                'highlights_published',
                'highlights_recent',
                'post_reports_open',
                'user_reports_open',
                'support_open',
            ]]);

        $data = $response->json('data');
        $this->assertSame(1, $data['app_users_total']);
        $this->assertSame(1, $data['app_users_new_7d']);
        $this->assertCount(6, $data['user_growth_labels']);
        $this->assertCount(30, $data['user_growth_30d_dates']);
        $this->assertCount(30, $data['user_growth_30d_counts']);
        $this->assertGreaterThanOrEqual(1, array_sum($data['user_growth_30d_counts']));
        $this->assertSame(2, $data['highlights_total']);
        $this->assertSame(1, $data['highlights_published']);
        $this->assertSame(2, $data['live_streams_total']);
        $this->assertSame(1, $data['live_streams_on_air']);
        $this->assertSame(1, $data['support_open']);
        $this->assertArrayNotHasKey('cloudflare', $data);
        $this->assertArrayNotHasKey('google_analytics', $data);
    }

    public function test_cricket_match_counts_split_by_kind(): void
    {
        $admin = $this->admin();

        $this->createTournamentMatch($admin);
        $this->createQuickMatch($admin);
        $this->createQuickMatch($admin, ['status' => MatchStatusEnum::COMPLETED->value]);

        $response = $this->actingAs($admin, 'api')->getJson(self::CRICKET_URL);

        $response->assertOk()
            ->assertJsonMissingPath('data.players_total')
            ->assertJsonMissingPath('data.app_users_total')
            ->assertJsonMissingPath('data.users_by_active_platform')
            ->assertJsonMissingPath('data.player_growth_labels')
            ->assertJsonStructure(['data' => [
                'matches_total',
                'quick_matches_total',
                'quick_matches_live',
                'quick_matches_completed_7d',
                'quick_matches_activity_dates',
                'quick_matches_activity_counts',
                'recent_quick_matches',
            ]]);

        $data = $response->json('data');
        $this->assertSame(1, $data['matches_total']);
        $this->assertSame(0, $data['matches_completed']);
        $this->assertSame(2, $data['quick_matches_total']);
        $this->assertSame(1, $data['quick_matches_completed_7d']);
        $this->assertSame(1, $data['match_status_counts']['scheduled']);
        $this->assertSame(0, $data['match_status_counts']['completed']);
        $this->assertCount(2, $data['recent_quick_matches']);
        $this->assertCount(30, $data['match_activity_dates']);
        $this->assertSame(1, array_sum($data['match_activity_counts']));
        $this->assertSame(2, array_sum($data['quick_matches_activity_counts']));
    }

    public function test_cricket_lists_and_top_teams_exclude_quick_matches(): void
    {
        $admin = $this->admin();

        $tournamentLive = $this->createTournamentMatch($admin, [
            'status' => MatchStatusEnum::IN_PROGRESS->value,
        ]);
        $tournamentDone = $this->createTournamentMatch($admin, [
            'status' => MatchStatusEnum::COMPLETED->value,
            'winning_team_id' => null,
        ]);
        $tournamentDone->update(['winning_team_id' => $tournamentDone->home_team_id]);

        $quickLive = $this->createQuickMatch($admin, [
            'status' => MatchStatusEnum::IN_PROGRESS->value,
        ]);
        $quickDone = $this->createQuickMatch($admin, [
            'status' => MatchStatusEnum::COMPLETED->value,
            'winning_team_id' => null,
        ]);
        $quickDone->update(['winning_team_id' => $quickDone->home_team_id]);

        $data = $this->actingAs($admin, 'api')->getJson(self::CRICKET_URL)->assertOk()->json('data');

        $liveIds = collect($data['live_matches'])->pluck('id')->all();
        $this->assertContains($tournamentLive->id, $liveIds);
        $this->assertNotContains($quickLive->id, $liveIds);

        $recentIds = collect($data['recent_matches'])->pluck('id')->all();
        $this->assertContains($tournamentDone->id, $recentIds);
        $this->assertNotContains($quickDone->id, $recentIds);

        $topTeamIds = collect($data['top_teams_by_wins'])->pluck('team_id')->all();
        $this->assertContains($tournamentDone->home_team_id, $topTeamIds);
        $this->assertNotContains($quickDone->home_team_id, $topTeamIds);
    }

    public function test_main_dashboard_stats_are_cached(): void
    {
        $admin = $this->admin();

        LiveStream::create([
            'title' => 'Cached on air',
            'status' => 'live',
            'provider' => 'external',
            'created_by' => $admin->id,
        ]);

        $first = $this->actingAs($admin, 'api')->getJson(self::MAIN_URL)->assertOk()->json('data');
        $this->assertSame(1, $first['live_streams_on_air']);
        $this->assertTrue(Cache::has('admin.main-dashboard-stats'));

        LiveStream::create([
            'title' => 'Second on air',
            'status' => 'live',
            'provider' => 'external',
            'created_by' => $admin->id,
        ]);

        $second = $this->actingAs($admin, 'api')->getJson(self::MAIN_URL)->assertOk()->json('data');
        $this->assertSame(1, $second['live_streams_on_air']);
    }
}
