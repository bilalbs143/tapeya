<?php

namespace Tests\Feature\Match;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TournamentScopedSquadTest extends TestCase
{
    use RefreshDatabase;

    private User $organizer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->organizer = $this->user();
    }

    private function user(): User
    {
        return User::factory()->create(['type' => 'user', 'status' => 'active']);
    }

    private function tournament(string $name): Tournament
    {
        return Tournament::create([
            'organizer_id' => $this->organizer->id,
            'tournament_name' => $name,
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Ground',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-20',
            'number_of_teams' => 4,
            'city' => 'Lahore',
        ]);
    }

    private function team(string $name): Team
    {
        return Team::create([
            'name' => $name, 'code' => strtoupper(substr($name, 0, 3)).uniqid(),
            'user_id' => $this->organizer->id, 'created_by' => $this->organizer->id,
        ]);
    }

    private function squadUrl(Tournament $t, Team $team): string
    {
        return "/api/v1/tournaments/{$t->id}/teams/{$team->id}/squad";
    }

    public function test_falls_back_to_club_roster_until_a_tournament_squad_is_saved(): void
    {
        $t = $this->tournament('Cup');
        $team = $this->team('Kings');
        [$a, $b] = [$this->user(), $this->user()];
        $team->players()->sync([$a->id, $b->id]);
        $t->teams()->attach($team->id);

        $this->actingAs($this->organizer, 'api')->getJson($this->squadUrl($t, $team))
            ->assertOk()
            ->assertJsonPath('data.own_squad', false)
            ->assertJsonCount(2, 'data.players');

        $this->actingAs($this->organizer, 'api')->getJson("/api/v1/tournaments/{$t->id}/teams")
            ->assertOk()
            ->assertJsonPath('data.0.squad_count', 2)
            ->assertJsonPath('data.0.own_squad', false);
    }

    public function test_editing_a_squad_in_one_tournament_leaves_other_tournaments_and_the_club_roster_alone(): void
    {
        $t1 = $this->tournament('Cup One');
        $t2 = $this->tournament('Cup Two');
        $team = $this->team('Kings');
        [$a, $b, $c] = [$this->user(), $this->user(), $this->user()];
        $team->players()->sync([$a->id, $b->id]);
        $t1->teams()->attach($team->id);
        $t2->teams()->attach($team->id);

        $this->actingAs($this->organizer, 'api')
            ->putJson($this->squadUrl($t1, $team), ['player_ids' => [$b->id, $c->id]])
            ->assertOk();

        $t1Ids = collect($this->actingAs($this->organizer, 'api')->getJson($this->squadUrl($t1, $team))
            ->assertJsonPath('data.own_squad', true)->json('data.players'))->pluck('id')->sort()->values()->all();
        $t2Ids = collect($this->actingAs($this->organizer, 'api')->getJson($this->squadUrl($t2, $team))
            ->assertJsonPath('data.own_squad', false)->json('data.players'))->pluck('id')->sort()->values()->all();

        $this->assertSame(collect([$b->id, $c->id])->sort()->values()->all(), $t1Ids);
        $this->assertSame(collect([$a->id, $b->id])->sort()->values()->all(), $t2Ids);
        $this->assertEqualsCanonicalizing([$a->id, $b->id], $team->players()->pluck('users.id')->all());
    }

    public function test_a_player_can_only_be_on_one_team_per_tournament(): void
    {
        $t = $this->tournament('Cup');
        $kings = $this->team('Kings');
        $hawks = $this->team('Hawks');
        $p = $this->user();
        $t->teams()->attach([$kings->id, $hawks->id]);

        $this->actingAs($this->organizer, 'api')
            ->putJson($this->squadUrl($t, $kings), ['player_ids' => [$p->id]])->assertOk();

        $this->actingAs($this->organizer, 'api')
            ->putJson($this->squadUrl($t, $hawks), ['player_ids' => [$p->id]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['player_ids']);
    }

    public function test_match_squad_must_come_from_the_tournament_squad(): void
    {
        $t = $this->tournament('Cup');
        $kings = $this->team('Kings');
        $hawks = $this->team('Hawks');
        [$a, $b] = [$this->user(), $this->user()];
        $kings->players()->sync([$a->id, $b->id]);
        $t->teams()->attach([$kings->id, $hawks->id]);
        // Tournament squad drops $a even though they're still on the club roster.
        $this->actingAs($this->organizer, 'api')
            ->putJson($this->squadUrl($t, $kings), ['player_ids' => [$b->id]])->assertOk();

        $match = TournamentMatch::create([
            'tournament_id' => $t->id,
            'home_team_id' => $kings->id,
            'away_team_id' => $hawks->id,
            'match_date' => '2026-12-11',
            'match_time' => '10:00:00',
            'venue_name' => 'Ground',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => 'scheduled',
        ]);
        $url = "/api/v1/matches/{$match->id}/teams/{$kings->id}/squad";

        $this->actingAs($this->organizer, 'api')->postJson($url, ['player_ids' => [$a->id]])->assertForbidden();
        $this->actingAs($this->organizer, 'api')->postJson($url, ['player_ids' => [$b->id]])->assertOk();
    }

    public function test_outsiders_cannot_edit_a_tournament_squad(): void
    {
        $t = $this->tournament('Cup');
        $team = $this->team('Kings');
        $t->teams()->attach($team->id);

        $this->actingAs($this->user(), 'api')
            ->putJson($this->squadUrl($t, $team), ['player_ids' => []])
            ->assertForbidden();
    }

    public function test_reset_returns_the_team_to_its_club_roster(): void
    {
        $t = $this->tournament('Cup');
        $team = $this->team('Kings');
        [$a, $b] = [$this->user(), $this->user()];
        $team->players()->sync([$a->id]);
        $t->teams()->attach($team->id);
        $this->actingAs($this->organizer, 'api')->putJson($this->squadUrl($t, $team), ['player_ids' => [$b->id]])->assertOk();

        $this->actingAs($this->organizer, 'api')->deleteJson($this->squadUrl($t, $team))->assertOk();

        $response = $this->actingAs($this->organizer, 'api')->getJson($this->squadUrl($t, $team))
            ->assertJsonPath('data.own_squad', false);
        $this->assertSame([$a->id], collect($response->json('data.players'))->pluck('id')->all());
    }

    public function test_reset_is_refused_when_the_club_roster_clashes_with_another_team(): void
    {
        $t = $this->tournament('Cup');
        $kings = $this->team('Kings');
        $hawks = $this->team('Hawks');
        $p = $this->user();
        $kings->players()->sync([$p->id]);
        $t->teams()->attach([$kings->id, $hawks->id]);
        $this->actingAs($this->organizer, 'api')->putJson($this->squadUrl($t, $kings), ['player_ids' => []])->assertOk();
        $this->actingAs($this->organizer, 'api')->putJson($this->squadUrl($t, $hawks), ['player_ids' => [$p->id]])->assertOk();

        $this->actingAs($this->organizer, 'api')->deleteJson($this->squadUrl($t, $kings))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['player_ids']);
    }
}
