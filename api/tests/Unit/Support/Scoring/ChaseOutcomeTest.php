<?php

namespace Tests\Unit\Support\Scoring;

use App\Models\TournamentMatch;
use App\Support\Scoring\ChaseOutcome;
use App\Support\Scoring\InningsLimits;
use PHPUnit\Framework\TestCase;

class ChaseOutcomeTest extends TestCase
{
    private function limits(int $overs = 20, int $playersPerSide = 11): InningsLimits
    {
        $match = new TournamentMatch;
        $match->overs = $overs;
        $match->players_per_side = $playersPerSide;

        return InningsLimits::for($match);
    }

    public function test_reaching_the_target_wins_by_wickets_in_hand(): void
    {
        $outcome = ChaseOutcome::decide(151, 151, 3, $this->limits());

        $this->assertTrue($outcome->chasingSideWon);
        $this->assertSame(7, $outcome->winByWickets);
        $this->assertNull($outcome->winByRuns);
    }

    public function test_par_is_a_tie(): void
    {
        $outcome = ChaseOutcome::decide(151, 150, 9, $this->limits());

        $this->assertTrue($outcome->tied);
        $this->assertFalse($outcome->chasingSideWon);
        $this->assertFalse($outcome->defendingSideWon());
    }

    public function test_falling_short_loses_by_runs_below_par(): void
    {
        $outcome = ChaseOutcome::decide(151, 140, 10, $this->limits());

        $this->assertTrue($outcome->defendingSideWon());
        $this->assertSame(10, $outcome->winByRuns);
    }

    public function test_limits_follow_match_overs_and_side_size(): void
    {
        $limits = $this->limits(overs: 5, playersPerSide: 2);

        $this->assertSame(30, $limits->maxBalls);
        $this->assertSame(1, $limits->maxWickets);
        $this->assertTrue($limits->isAllOut(1));
        $this->assertTrue($limits->ballsUsedUp(30));
        $this->assertSame(4, $limits->ballsRemaining(26));
        $this->assertSame(5, $limits->oversLimit());
    }
}
