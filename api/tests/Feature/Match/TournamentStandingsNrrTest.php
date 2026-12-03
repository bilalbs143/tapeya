<?php

namespace Tests\Feature\Match;

use App\Models\Ball;
use App\Models\Innings;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\TournamentStandingsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** NRR charges a bowled-out side its full quota of overs. */
class TournamentStandingsNrrTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_side_bowled_out_early_is_charged_its_full_overs(): void
    {
        $org = User::factory()->create(['type' => 'user', 'status' => 'active']);
        [$striker, $partner, $bowler] = User::factory()->count(3)->create(['type' => 'user', 'status' => 'active'])->all();
        $t = Tournament::create([
            'organizer_id' => $org->id,
            'tournament_name' => 'NRR Cup',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Ground',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-30',
            'number_of_teams' => 2,
            'city' => 'Lahore',
        ]);
        $lions = Team::create(['name' => 'Lions', 'code' => 'LNS', 'user_id' => $org->id, 'created_by' => $org->id]);
        $kings = Team::create(['name' => 'Kings', 'code' => 'KGS', 'user_id' => $org->id, 'created_by' => $org->id]);
        $t->teams()->attach([$lions->id, $kings->id]);

        // 1-over, 2-a-side: Lions 15/0 off 6 balls; Kings 12/1 off 3 balls (all out) — Lions win by 3.
        $match = TournamentMatch::create([
            'tournament_id' => $t->id,
            'home_team_id' => $kings->id,
            'away_team_id' => $lions->id,
            'match_date' => '2026-12-03',
            'match_time' => '10:00:00',
            'players_per_side' => 2,
            'overs' => 1,
            'status' => 'completed',
            'winning_team_id' => $lions->id,
        ]);
        $this->innings($match, 1, $lions, $kings, [3, 3, 3, 3, 2, 1], null, $striker, $partner, $bowler);
        $this->innings($match, 2, $kings, $lions, [6, 6, 0], 3, $striker, $partner, $bowler);

        $rows = collect(app(TournamentStandingsService::class)->computeForTournament($t))
            ->flatMap(fn ($v) => is_array($v) && isset($v['team_id']) ? [$v] : (array) ($v['teams'] ?? $v))
            ->filter(fn ($r) => is_array($r) && isset($r['team_id']))
            ->keyBy('team_id');

        // Lions: 15/1 ov − 12/1 ov = +3.  Without the rule: 15 − 24 = −9.
        $this->assertSame(3.0, (float) $rows[$lions->id]['nrr']);
        $this->assertSame(-3.0, (float) $rows[$kings->id]['nrr']);
    }

    /** @param list<int> $runs */
    private function innings(TournamentMatch $m, int $n, Team $bat, Team $bowl, array $runs, ?int $wicketOnBall, User $s, User $ns, User $b): void
    {
        $inn = Innings::create([
            'match_id' => $m->id,
            'innings_number' => $n,
            'batting_team_id' => $bat->id,
            'bowling_team_id' => $bowl->id,
            'status' => 'completed',
        ]);
        foreach ($runs as $i => $r) {
            $out = $wicketOnBall === $i + 1;
            Ball::create([
                'innings_id' => $inn->id,
                'over' => 0,
                'ball_in_over' => $i + 1,
                'striker_id' => $s->id,
                'non_striker_id' => $ns->id,
                'bowler_id' => $b->id,
                'runs' => $r,
                'runs_off_bat' => $r,
                'is_wicket' => $out,
                'dismissal_type' => $out ? 'bowled' : null,
                'out_player_id' => $out ? $s->id : null,
            ]);
        }
    }
}
