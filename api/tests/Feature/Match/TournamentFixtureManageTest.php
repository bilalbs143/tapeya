<?php

namespace Tests\Feature\Match;

use App\Enums\Event\MatchStatusEnum;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class TournamentFixtureManageTest extends TestCase
{
    use RefreshDatabase;

    private User $organizer;

    private Tournament $tournament;

    private Team $home;

    private Team $away;

    private Team $third;

    protected function setUp(): void
    {
        parent::setUp();

        $this->organizer = User::factory()->create(['type' => 'user', 'status' => 'active']);
        $this->tournament = Tournament::create([
            'organizer_id' => $this->organizer->id,
            'tournament_name' => 'Fixture Cup',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Ground',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addWeek()->toDateString(),
            'number_of_teams' => 4,
            'city' => 'Lahore',
        ]);

        [$this->home, $this->away, $this->third] = collect(['Lions', 'Tigers', 'Hawks'])->map(fn ($name) => Team::create([
            'name' => $name,
            'code' => strtoupper(substr($name, 0, 3)).uniqid(),
            'user_id' => $this->organizer->id,
            'created_by' => $this->organizer->id,
        ]))->all();

        $this->tournament->teams()->attach([$this->home->id, $this->away->id, $this->third->id]);
    }

    private function fixture(string $status = 'scheduled'): TournamentMatch
    {
        return TournamentMatch::create([
            'tournament_id' => $this->tournament->id,
            'home_team_id' => $this->home->id,
            'away_team_id' => $this->away->id,
            'match_date' => now()->toDateString(),
            'match_time' => '10:00:00',
            'venue_name' => 'Ground',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => $status,
        ]);
    }

    public function test_organizer_reschedules_a_scheduled_fixture(): void
    {
        $match = $this->fixture();

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/matches/{$match->id}", [
                'match_date' => now()->addDays(2)->toDateString(),
                'match_time' => '15:30',
                'venue_name' => 'New Ground',
                'overs' => 10,
                'away_team_id' => $this->third->id,
            ])
            ->assertOk();

        $match->refresh();
        $this->assertSame('New Ground', $match->venue_name);
        $this->assertSame(10, (int) $match->overs);
        $this->assertSame((int) $this->third->id, (int) $match->away_team_id);
    }

    public function test_started_fixture_cannot_be_changed_or_removed(): void
    {
        $match = $this->fixture(MatchStatusEnum::TOSS_DONE->value);

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/matches/{$match->id}", ['overs' => 5])
            ->assertStatus(409);
        $this->actingAs($this->organizer, 'api')
            ->deleteJson("/api/v1/matches/{$match->id}")
            ->assertStatus(409);

        $this->assertSame(20, (int) $match->fresh()->overs);
    }

    public function test_non_staff_cannot_edit_or_remove(): void
    {
        $match = $this->fixture();
        $stranger = User::factory()->create(['type' => 'user', 'status' => 'active']);

        $this->actingAs($stranger, 'api')
            ->patchJson("/api/v1/matches/{$match->id}", ['overs' => 5])
            ->assertForbidden();
        $this->actingAs($stranger, 'api')
            ->deleteJson("/api/v1/matches/{$match->id}")
            ->assertForbidden();
    }

    public function test_organizer_removes_a_scheduled_fixture(): void
    {
        $match = $this->fixture();

        $this->actingAs($this->organizer, 'api')
            ->deleteJson("/api/v1/matches/{$match->id}")
            ->assertOk();

        $this->assertNull(TournamentMatch::query()->find($match->id));
    }

    public function test_tournament_teams_include_squad_count(): void
    {
        $this->home->players()->attach(User::factory()->count(3)->create()->pluck('id'));

        $response = $this->actingAs($this->organizer, 'api')
            ->getJson("/api/v1/tournaments/{$this->tournament->id}/teams")
            ->assertOk();

        $rows = collect($response->json('data'))->keyBy('id');
        $this->assertSame(3, $rows[$this->home->id]['squad_count']);
        $this->assertSame(0, $rows[$this->away->id]['squad_count']);
    }

    public function test_changing_a_side_drops_the_old_sides_match_squad(): void
    {
        $match = $this->fixture();
        $keeper = User::factory()->create(['type' => 'user', 'status' => 'active']);
        $gone = User::factory()->create(['type' => 'user', 'status' => 'active']);
        DB::table('match_squads')->insert([
            ['match_id' => $match->id, 'team_id' => $this->home->id, 'user_id' => $keeper->id, 'created_at' => now(), 'updated_at' => now()],
            ['match_id' => $match->id, 'team_id' => $this->away->id, 'user_id' => $gone->id, 'created_at' => now(), 'updated_at' => now()],
        ]);
        DB::table('match_players')->insert([
            'match_id' => $match->id, 'team_id' => $this->away->id, 'user_id' => $gone->id, 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/matches/{$match->id}", ['away_team_id' => $this->third->id])
            ->assertOk();

        $this->assertSame(0, DB::table('match_squads')->where('match_id', $match->id)->where('team_id', $this->away->id)->count());
        $this->assertSame(0, DB::table('match_players')->where('match_id', $match->id)->where('team_id', $this->away->id)->count());
        $this->assertSame(1, DB::table('match_squads')->where('match_id', $match->id)->where('team_id', $this->home->id)->count());
    }
}
