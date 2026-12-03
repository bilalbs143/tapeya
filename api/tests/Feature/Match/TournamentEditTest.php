<?php

namespace Tests\Feature\Match;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\Tournament\TournamentMatchSchedulingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TournamentEditTest extends TestCase
{
    use RefreshDatabase;

    private User $organizer;

    private Tournament $tournament;

    protected function setUp(): void
    {
        parent::setUp();
        $this->organizer = User::factory()->create(['type' => 'user', 'status' => 'active']);
        $this->tournament = Tournament::create([
            'organizer_id' => $this->organizer->id,
            'tournament_name' => 'Edit Cup',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Home Ground',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addWeek()->toDateString(),
            'number_of_teams' => 4,
            'number_of_groups' => 2,
            'city' => 'Lahore',
        ]);
    }

    private function team(string $name, int $group): Team
    {
        $team = Team::create([
            'name' => $name,
            'code' => strtoupper(substr($name, 0, 3)).uniqid(),
            'user_id' => $this->organizer->id,
            'created_by' => $this->organizer->id,
        ]);
        $this->tournament->teams()->attach($team->id, ['group_index' => $group]);

        return $team;
    }

    public function test_organizer_edits_details(): void
    {
        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", [
                'tournament_name' => 'Edit Cup 2',
                'venue_name' => 'New Ground',
            ])
            ->assertOk()
            ->assertJsonPath('data.tournament_name', 'Edit Cup 2')
            ->assertJsonPath('data.venue_name', 'New Ground');
    }

    public function test_non_staff_cannot_edit(): void
    {
        $stranger = User::factory()->create(['type' => 'user', 'status' => 'active']);

        $this->actingAs($stranger, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", ['tournament_name' => 'Nope'])
            ->assertForbidden();
    }

    public function test_cap_cannot_drop_below_attached_teams(): void
    {
        $this->team('Lions', 1);
        $this->team('Tigers', 2);
        $this->team('Hawks', 2);

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", ['number_of_teams' => 2])
            ->assertUnprocessable();
    }

    public function test_groups_lock_once_fixtures_exist_or_teams_sit_in_removed_group(): void
    {
        $lions = $this->team('Lions', 1);
        $this->team('Tigers', 2);

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", ['number_of_groups' => 1])
            ->assertUnprocessable();

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", ['number_of_groups' => 3])
            ->assertOk();

        $other = $this->team('Hawks', 1);
        TournamentMatch::create([
            'tournament_id' => $this->tournament->id,
            'home_team_id' => $lions->id,
            'away_team_id' => $other->id,
            'match_date' => now()->toDateString(),
            'match_time' => '10:00:00',
            'venue_name' => 'Home Ground',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => 'scheduled',
        ]);

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", ['number_of_groups' => 4])
            ->assertUnprocessable();
    }

    public function test_new_fixture_without_a_format_starts_at_the_standard_one(): void
    {
        $home = $this->team('Lions', 1);
        $away = $this->team('Tigers', 1);

        $response = $this->actingAs($this->organizer, 'api')
            ->postJson("/api/v1/tournaments/{$this->tournament->id}/matches", [
                'home_team_id' => $home->id,
                'away_team_id' => $away->id,
                'match_date' => now()->toDateString(),
                'match_time' => '14:00',
            ])
            ->assertCreated();

        $response->assertJsonPath('data.overs', TournamentMatchSchedulingService::DEFAULT_OVERS)
            ->assertJsonPath('data.players_per_side', TournamentMatchSchedulingService::DEFAULT_PLAYERS_PER_SIDE)
            ->assertJsonPath('data.venue_name', 'Home Ground');
    }

    public function test_tournament_has_no_match_format_settings(): void
    {
        $url = "/api/v1/tournaments/{$this->tournament->id}";

        $this->actingAs($this->organizer, 'api')->getJson($url)
            ->assertOk()
            ->assertJsonMissingPath('data.tie_policy')
            ->assertJsonMissingPath('data.super_over_balls')
            ->assertJsonMissingPath('data.default_overs')
            ->assertJsonMissingPath('data.default_players_per_side');
    }

    public function test_fixture_can_be_marked_knockout(): void
    {
        $home = $this->team('Lions', 1);
        $away = $this->team('Tigers', 1);

        $this->actingAs($this->organizer, 'api')
            ->postJson("/api/v1/tournaments/{$this->tournament->id}/matches", [
                'home_team_id' => $home->id,
                'away_team_id' => $away->id,
                'match_date' => now()->toDateString(),
                'match_time' => '14:00',
                'is_knockout' => true,
            ])
            ->assertCreated()
            ->assertJsonPath('data.is_knockout', true);
    }

    public function test_end_date_alone_cannot_precede_the_stored_start_date(): void
    {
        $before = now()->subDay()->toDateString();

        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$this->tournament->id}", ['end_date' => $before])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['end_date']);
    }
}
