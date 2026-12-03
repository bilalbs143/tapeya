<?php

namespace Tests\Feature\Match;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\User;
use App\Services\Tournament\TournamentSquadService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Backoffice `squad_player_count` follows the effective squads, not only club rosters. */
class TournamentSquadPlayerCountTest extends TestCase
{
    use RefreshDatabase;

    public function test_counts_tournament_squads_and_falls_back_to_club_rosters(): void
    {
        $organizer = User::factory()->create(['type' => 'user', 'status' => 'active']);
        $tournament = Tournament::create([
            'organizer_id' => $organizer->id,
            'tournament_name' => 'Count Cup',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Ground',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-30',
            'number_of_teams' => 4,
            'city' => 'Lahore',
        ]);

        $club = Team::create(['name' => 'Club', 'code' => 'CLB', 'user_id' => $organizer->id, 'created_by' => $organizer->id]);
        $own = Team::create(['name' => 'Own', 'code' => 'OWN', 'user_id' => $organizer->id, 'created_by' => $organizer->id]);
        $tournament->teams()->attach([$club->id, $own->id]);

        [$a, $b, $c, $d, $e] = User::factory()->count(5)->create(['type' => 'user', 'status' => 'active'])->all();
        $club->players()->attach([$a->id, $b->id]);
        // The second club's roster (3) is replaced by a 2-player tournament squad.
        $own->players()->attach([$c->id, $d->id, $e->id]);
        app(TournamentSquadService::class)->save($tournament, $own, [$c->id, $d->id]);

        $count = Tournament::query()->withSquadPlayerCount()->findOrFail($tournament->id)->squad_player_count;

        $this->assertSame(4, (int) $count);
    }
}
