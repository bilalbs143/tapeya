<?php

namespace Tests\Unit\Services\Scoring;

use App\Models\TournamentMatch;
use App\Services\MatchCompletionService;
use App\Services\PlayerStatsService;
use App\Services\SuperOver\SuperOverService;
use App\Services\TournamentStandingsService;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\TestCase;

/**
 * A Super Over decides the winner but stays out of NRR and player aggregates
 * (docs/SUPER_OVER.md §7.5; cases 2, 24, 37).
 */
class SuperOverExclusionsTest extends TestCase
{
    use BuildsScoringMatch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpScoringMatch(overs: 1, playersPerSide: 3);
        $sixSingles = array_fill(0, 6, ['runs' => 1, 'runs_off_bat' => 1]);
        $this->recordSequence($this->innings1, $sixSingles);
        $this->recordSequence($this->innings2, $sixSingles);
        $this->evaluate();
    }

    private function evaluate(): void
    {
        app(MatchCompletionService::class)->evaluate($this->scoringMatch->fresh(['innings']));
    }

    /** Team B sets 6 in the Super Over; Team A (player 2 batting) chases it with two boundaries. */
    private function teamAWinsSuperOver(): void
    {
        [$first, $second] = app(SuperOverService::class)
            ->start($this->scoringMatch, 6, null, (int) $this->innings2->batting_team_id)
            ->all();
        $this->recordSequence($first, array_fill(0, 6, ['runs' => 1, 'runs_off_bat' => 1]));
        $this->evaluate();
        $this->recordSequence($second, array_fill(0, 2, [
            'runs' => 4, 'runs_off_bat' => 4, 'striker_id' => $this->player(2)->id,
        ]));
        $this->evaluate();
    }

    /** @return array<int, array<string, mixed>> keyed by team id */
    private function standings(): array
    {
        $service = app(TournamentStandingsService::class);
        $match = TournamentMatch::query()->with($service->matchRelationsForStandings())->findOrFail($this->scoringMatch->id);
        $rows = $service->computeStandingsForTeamsAndMatches(collect([$match->homeTeam, $match->awayTeam]), collect([$match]));

        return collect($rows)->keyBy('team_id')->all();
    }

    public function test_super_over_winner_takes_full_points_and_nrr_ignores_it(): void
    {
        $this->teamAWinsSuperOver();
        $teamA = (int) $this->innings1->batting_team_id;
        $teamB = (int) $this->innings2->batting_team_id;

        $table = $this->standings();

        $this->assertSame((int) $this->scoringMatch->fresh()->winning_team_id, $teamA);
        $this->assertSame(2, $table[$teamA]['points']);
        $this->assertSame(1, $table[$teamA]['won']);
        $this->assertSame(0, $table[$teamB]['points']);
        $this->assertSame(1, $table[$teamB]['lost']);
        // Main innings were 6 off 6 each way: NRR is level whatever happened in the Super Over.
        $this->assertEquals(0.0, $table[$teamA]['nrr']);
        $this->assertEquals(0.0, $table[$teamB]['nrr']);
    }

    public function test_finished_tie_shares_the_points(): void
    {
        app(SuperOverService::class)->finishTie($this->scoringMatch);

        $table = $this->standings();

        foreach ($table as $row) {
            $this->assertSame(1, $row['points']);
            $this->assertSame(1, $row['tied']);
        }
    }

    public function test_match_player_aggregates_leave_out_super_over_balls(): void
    {
        $this->teamAWinsSuperOver();
        $stats = app(PlayerStatsService::class);

        $batting = collect($stats->computeBattingForMatch($this->scoringMatch->id))->keyBy('player_id');
        $bowling = collect($stats->computeBowlingForMatch($this->scoringMatch->id))->keyBy('player_id');

        // Player 2 only batted in the Super Over; player 0 faced the 6 main-innings balls of innings 1 and 2.
        $this->assertFalse($batting->has($this->player(2)->id));
        $this->assertSame(12, $batting[$this->player(0)->id]['balls_faced']);
        $this->assertSame(12, $bowling[$this->player(6)->id]['runs_conceded']);
    }
}
