<?php

namespace Tests\Feature\Match;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TournamentVisibilityTest extends TestCase
{
    use RefreshDatabase;

    private function user(): User
    {
        return User::factory()->create(['type' => 'user', 'status' => 'active']);
    }

    private function tournament(User $organizer, string $type): Tournament
    {
        return Tournament::create([
            'organizer_id' => $organizer->id,
            'tournament_name' => 'Gate Cup',
            'tournament_type' => $type,
            'venue_name' => 'Ground',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addWeek()->toDateString(),
            'number_of_teams' => 4,
            'city' => 'Lahore',
        ]);
    }

    /** @return list<string> */
    private function readUrls(Tournament $t): array
    {
        return [
            "/api/v1/tournaments/{$t->id}",
            "/api/v1/tournaments/{$t->id}/teams",
            "/api/v1/tournaments/{$t->id}/matches",
            "/api/v1/tournaments/{$t->id}/standings",
            "/api/v1/tournaments/{$t->id}/season-stats",
            "/api/v1/tournaments/{$t->id}/squad-occupancy",
        ];
    }

    public function test_private_tournament_is_hidden_from_outsiders(): void
    {
        $t = $this->tournament($this->user(), 'private_tournament');
        $outsider = $this->user();

        foreach ($this->readUrls($t) as $url) {
            $this->actingAs($outsider, 'api')->getJson($url)->assertForbidden();
        }
        $this->actingAs($outsider, 'api')->postJson("/api/v1/tournaments/{$t->id}/like")->assertForbidden();
    }

    public function test_private_tournament_is_visible_to_staff_and_team_players(): void
    {
        $organizer = $this->user();
        $t = $this->tournament($organizer, 'private_tournament');
        $player = $this->user();
        $team = Team::create([
            'name' => 'Lions',
            'code' => 'LIO'.uniqid(),
            'user_id' => $organizer->id,
            'created_by' => $organizer->id,
        ]);
        $team->players()->attach($player->id);
        $t->teams()->attach($team->id);

        foreach ([$organizer, $player] as $viewer) {
            foreach ($this->readUrls($t) as $url) {
                $this->actingAs($viewer, 'api')->getJson($url)->assertOk();
            }
        }
    }

    public function test_open_tournament_is_visible_to_anyone_signed_in(): void
    {
        $t = $this->tournament($this->user(), 'open_tournament');
        $outsider = $this->user();

        foreach ($this->readUrls($t) as $url) {
            $this->actingAs($outsider, 'api')->getJson($url)->assertOk();
        }
    }

    public function test_private_fixture_reads_are_hidden_from_outsiders(): void
    {
        $organizer = $this->user();
        $t = $this->tournament($organizer, 'private_tournament');
        [$home, $away] = collect(['Lions', 'Tigers'])->map(fn ($name) => Team::create([
            'name' => $name, 'code' => strtoupper(substr($name, 0, 3)).uniqid(),
            'user_id' => $organizer->id, 'created_by' => $organizer->id,
        ]))->all();
        $t->teams()->attach([$home->id, $away->id]);
        $match = TournamentMatch::create([
            'tournament_id' => $t->id, 'home_team_id' => $home->id, 'away_team_id' => $away->id,
            'match_date' => now()->toDateString(), 'match_time' => '10:00:00', 'venue_name' => 'Ground',
            'players_per_side' => 11, 'overs' => 20, 'status' => 'scheduled',
        ]);
        $urls = [
            "/api/v1/matches/{$match->id}",
            "/api/v1/matches/{$match->id}/teams/{$home->id}/squad",
            "/api/v1/matches/{$match->id}/teams/{$home->id}/playing-eleven",
        ];

        foreach ($urls as $url) {
            $this->actingAs($this->user(), 'api')->getJson($url)->assertForbidden();
            $this->actingAs($organizer, 'api')->getJson($url)->assertOk();
        }
    }
}
