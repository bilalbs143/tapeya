<?php

namespace Tests\Feature\Match;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MatchFeedTest extends TestCase
{
    use RefreshDatabase;

    private User $viewer;

    private Team $home;

    private Team $away;

    protected function setUp(): void
    {
        parent::setUp();
        $this->viewer = User::factory()->create(['type' => 'user', 'status' => 'active']);
        $this->home = Team::create(['name' => 'Kings', 'code' => 'KNG', 'user_id' => $this->viewer->id, 'created_by' => $this->viewer->id]);
        $this->away = Team::create(['name' => 'Hawks', 'code' => 'HWK', 'user_id' => $this->viewer->id, 'created_by' => $this->viewer->id]);
    }

    private function tournament(string $name, string $type = 'open_tournament'): Tournament
    {
        return Tournament::create([
            'organizer_id' => $this->viewer->id,
            'tournament_name' => $name,
            'tournament_type' => $type,
            'venue_name' => 'Ground',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-30',
            'number_of_teams' => 4,
            'city' => 'Lahore',
        ]);
    }

    private function match(Tournament $t, string $status, string $date): TournamentMatch
    {
        return TournamentMatch::create([
            'tournament_id' => $t->id,
            'home_team_id' => $this->home->id,
            'away_team_id' => $this->away->id,
            'match_date' => $date,
            'match_time' => '10:00:00',
            'venue_name' => 'Ground',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => $status,
        ]);
    }

    public function test_lists_open_tournament_fixtures_live_first_and_hides_private_and_cancelled(): void
    {
        $open = $this->tournament('Open Cup');
        $private = $this->tournament('Private Cup', 'private_tournament');
        $result = $this->match($open, 'completed', '2026-12-02');
        $upcoming = $this->match($open, 'scheduled', '2026-12-20');
        $live = $this->match($open, 'in_progress', '2026-12-05');
        $this->match($open, 'cancelled', '2026-12-06');
        $this->match($private, 'in_progress', '2026-12-05');

        $response = $this->actingAs($this->viewer, 'api')->getJson('/api/v1/matches/feed')->assertOk();

        $this->assertSame([$live->id, $upcoming->id, $result->id], collect($response->json('data.items'))->pluck('id')->all());
        $this->assertSame([['id' => $open->id, 'name' => 'Open Cup']], $response->json('data.tournaments'));
        $this->assertNull($response->json('data.next_page'));
    }

    public function test_upcoming_fixtures_run_soonest_first_and_results_latest_first(): void
    {
        $open = $this->tournament('Open Cup');
        $olderResult = $this->match($open, 'completed', '2026-12-02');
        $later = $this->match($open, 'scheduled', '2026-12-20');
        $newerResult = $this->match($open, 'completed', '2026-12-04');
        $sooner = $this->match($open, 'scheduled', '2026-12-08');
        $soonerLate = $this->match($open, 'scheduled', '2026-12-08');
        $soonerLate->update(['match_time' => '16:00:00']);

        $ids = collect($this->actingAs($this->viewer, 'api')->getJson('/api/v1/matches/feed')->assertOk()->json('data.items'))->pluck('id')->all();

        $this->assertSame([$sooner->id, $soonerLate->id, $later->id, $newerResult->id, $olderResult->id], $ids);
    }

    public function test_paginates_and_filters_by_tournament(): void
    {
        $a = $this->tournament('A Cup');
        $b = $this->tournament('B Cup');
        foreach (range(1, 3) as $d) {
            $this->match($a, 'completed', "2026-12-0{$d}");
        }
        $onlyB = $this->match($b, 'completed', '2026-12-09');

        $first = $this->actingAs($this->viewer, 'api')->getJson('/api/v1/matches/feed?per_page=2')->assertOk();
        $this->assertCount(2, $first->json('data.items'));
        $this->assertSame(2, $first->json('data.next_page'));

        $second = $this->actingAs($this->viewer, 'api')->getJson('/api/v1/matches/feed?per_page=2&page=2')->assertOk();
        $this->assertCount(2, $second->json('data.items'));
        $this->assertNull($second->json('data.next_page'));

        $filtered = $this->actingAs($this->viewer, 'api')->getJson("/api/v1/matches/feed?tournament_id={$b->id}")->assertOk();
        $this->assertSame([$onlyB->id], collect($filtered->json('data.items'))->pluck('id')->all());
    }
}
