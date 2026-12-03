<?php

namespace Tests\Feature\Match;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FixtureGeneratorTest extends TestCase
{
    use RefreshDatabase;

    private User $organizer;

    private function tournament(int $groups, int $cap): Tournament
    {
        $this->organizer = User::factory()->create(['type' => 'user', 'status' => 'active']);

        return Tournament::create([
            'organizer_id' => $this->organizer->id,
            'tournament_name' => 'Gen Cup',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Gen Ground',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-30',
            'number_of_teams' => $cap,
            'number_of_groups' => $groups,
            'default_overs' => 6,
            'default_players_per_side' => 8,
            'city' => 'Lahore',
        ]);
    }

    /** @return list<Team> */
    private function attach(Tournament $t, int $count, ?int $group = null): array
    {
        $teams = [];
        for ($i = 0; $i < $count; $i++) {
            $team = Team::create([
                'name' => "T{$group}-{$i}",
                'code' => 'T'.uniqid(),
                'user_id' => $this->organizer->id,
                'created_by' => $this->organizer->id,
            ]);
            $t->teams()->attach($team->id, ['group_index' => $group]);
            $teams[] = $team;
        }

        return $teams;
    }

    private function generate(Tournament $t, array $body)
    {
        return $this->actingAs($this->organizer, 'api')
            ->postJson("/api/v1/tournaments/{$t->id}/fixtures/generate", $body + [
                'start_date' => '2026-12-10',
                'times' => ['10:00', '14:00'],
            ]);
    }

    public function test_single_table_round_robin_dry_run_creates_nothing(): void
    {
        $t = $this->tournament(1, 5);
        $this->attach($t, 5);

        $response = $this->generate($t, ['dry_run' => true])->assertOk();

        $plan = $response->json('data.fixtures');
        $this->assertCount(10, $plan); // 5 choose 2
        $this->assertSame(0, TournamentMatch::query()->count());

        // Two slots a day → 10 fixtures span 5 days.
        $this->assertSame('2026-12-10', $plan[0]['match_date']);
        $this->assertSame('14:00', $plan[1]['match_time']);
        $this->assertSame('2026-12-14', $plan[9]['match_date']);

        $pairs = collect($plan)->map(fn ($p) => min($p['home_team_id'], $p['away_team_id']).'-'.max($p['home_team_id'], $p['away_team_id']));
        $this->assertSame(10, $pairs->unique()->count());
    }

    public function test_groups_only_pair_within_group_and_inherit_defaults(): void
    {
        $t = $this->tournament(2, 8);
        $a = $this->attach($t, 4, 1);
        $b = $this->attach($t, 4, 2);

        $this->generate($t, [])->assertCreated()->assertJsonPath('data.created', 12);

        $groupA = collect($a)->pluck('id')->all();
        TournamentMatch::query()->get()->each(function (TournamentMatch $m) use ($groupA) {
            $inA = in_array($m->home_team_id, $groupA, true);
            $this->assertSame($inA, in_array($m->away_team_id, $groupA, true));
            $this->assertSame($inA ? 1 : 2, (int) $m->group_index);
            $this->assertSame(6, (int) $m->overs);
            $this->assertSame(8, (int) $m->players_per_side);
            $this->assertSame('Gen Ground', $m->venue_name);
        });
    }

    public function test_re_running_skips_existing_pairs(): void
    {
        $t = $this->tournament(1, 4);
        [$x, $y] = $this->attach($t, 4);
        TournamentMatch::create([
            'tournament_id' => $t->id,
            'home_team_id' => $y->id,
            'away_team_id' => $x->id,
            'match_date' => '2026-12-09',
            'match_time' => '10:00:00',
            'venue_name' => 'Gen Ground',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => 'scheduled',
        ]);

        $this->generate($t, [])->assertJsonPath('data.created', 5);
        $this->generate($t, [])->assertOk()->assertJsonPath('data.created', 0);
        $this->assertSame(6, TournamentMatch::query()->count());
    }

    public function test_non_staff_cannot_generate(): void
    {
        $t = $this->tournament(1, 4);
        $this->attach($t, 4);
        $stranger = User::factory()->create(['type' => 'user', 'status' => 'active']);

        $this->actingAs($stranger, 'api')
            ->postJson("/api/v1/tournaments/{$t->id}/fixtures/generate", ['start_date' => '2026-12-10', 'times' => ['10:00']])
            ->assertForbidden();
    }

    public function test_dry_run_lists_teams_left_out_for_having_no_group(): void
    {
        $t = $this->tournament(2, 8);
        $this->attach($t, 2, 1);
        $this->attach($t, 2, 2);
        [$loose] = $this->attach($t, 1);

        $this->generate($t, ['dry_run' => true])
            ->assertOk()
            ->assertJsonCount(2, 'data.fixtures')
            ->assertJsonPath('data.skipped_teams.0.id', $loose->id)
            ->assertJsonCount(1, 'data.skipped_teams');
    }

    public function test_more_than_four_daily_slots_is_refused(): void
    {
        $t = $this->tournament(1, 4);
        $this->attach($t, 4);

        $this->actingAs($this->organizer, 'api')
            ->postJson("/api/v1/tournaments/{$t->id}/fixtures/generate", [
                'start_date' => '2026-12-10',
                'times' => ['09:00', '11:00', '13:00', '15:00', '17:00'],
                'dry_run' => true,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('times');
    }

    public function test_a_team_moves_group_until_it_has_fixtures(): void
    {
        $t = $this->tournament(2, 8);
        [$a, $b] = $this->attach($t, 2, 1);
        $url = "/api/v1/tournaments/{$t->id}/teams/{$a->id}";

        $this->actingAs($this->organizer, 'api')->patchJson($url, ['group_index' => 2])->assertOk();
        $this->assertSame(2, (int) $t->teams()->where('teams.id', $a->id)->first()->pivot->group_index);

        TournamentMatch::create([
            'tournament_id' => $t->id,
            'home_team_id' => $a->id,
            'away_team_id' => $b->id,
            'match_date' => '2026-12-11',
            'match_time' => '10:00:00',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => 'scheduled',
        ]);

        $this->actingAs($this->organizer, 'api')->patchJson($url, ['group_index' => 1])->assertStatus(409);
        $this->assertSame(2, (int) $t->teams()->where('teams.id', $a->id)->first()->pivot->group_index);
    }

    public function test_a_full_group_takes_no_more_teams(): void
    {
        $t = $this->tournament(2, 4); // 2 per group
        [$a, $b] = $this->attach($t, 2, 1);
        [$c] = $this->attach($t, 1, 2);
        $extra = Team::create([
            'name' => 'Extra',
            'code' => 'T'.uniqid(),
            'user_id' => $this->organizer->id,
            'created_by' => $this->organizer->id,
        ]);

        $this->actingAs($this->organizer, 'api')
            ->postJson("/api/v1/tournaments/{$t->id}/teams", ['team_ids' => [$extra->id], 'group_index' => 1])
            ->assertStatus(422);
        $this->assertFalse($t->teams()->where('teams.id', $extra->id)->exists());

        // Moving into the full group is refused; into the group with room is fine.
        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$t->id}/teams/{$c->id}", ['group_index' => 1])
            ->assertStatus(422);
        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$t->id}/teams/{$a->id}", ['group_index' => 2])
            ->assertOk();
        // Re-saving a team's own group is not "moving into a full group".
        $this->actingAs($this->organizer, 'api')
            ->patchJson("/api/v1/tournaments/{$t->id}/teams/{$b->id}", ['group_index' => 1])
            ->assertOk();
    }
}
