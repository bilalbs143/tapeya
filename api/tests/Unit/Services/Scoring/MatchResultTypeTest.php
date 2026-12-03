<?php

namespace Tests\Unit\Services\Scoring;

use App\Enums\Event\MatchResultTypeEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Services\MatchCompletionService;
use App\Services\MatchLifecycleService;
use App\Services\SuperOver\SuperOverService;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\TestCase;

/**
 * result_type is set by every path that completes a match, and drives the result text.
 */
class MatchResultTypeTest extends TestCase
{
    use BuildsScoringMatch;

    private function playOver(int $runsPerBall): array
    {
        return array_fill(0, 6, ['runs' => $runsPerBall, 'runs_off_bat' => $runsPerBall]);
    }

    private function evaluate(): void
    {
        app(MatchCompletionService::class)->evaluate($this->scoringMatch->fresh(['innings']));
    }

    public function test_scored_win_is_normal(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->recordSequence($this->innings1, $this->playOver(2));
        $this->recordSequence($this->innings2, $this->playOver(1));
        $this->evaluate();

        $match = $this->scoringMatch->fresh();
        $this->assertSame(MatchResultTypeEnum::NORMAL, $match->result_type);
        $this->assertStringContainsString('won by 6 runs', $match->resultSummary());
    }

    public function test_level_scores_finished_by_the_scorer_are_a_tie(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->recordSequence($this->innings1, $this->playOver(1));
        $this->recordSequence($this->innings2, $this->playOver(1));
        $this->evaluate();
        app(SuperOverService::class)->finishTie($this->scoringMatch->fresh());

        $match = $this->scoringMatch->fresh();
        $this->assertSame(MatchResultTypeEnum::TIE, $match->result_type);
        $this->assertSame('Match tied', $match->resultSummary());
    }

    public function test_reopening_a_completed_match_clears_the_result_type(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->recordSequence($this->innings1, $this->playOver(2));
        $chase = $this->recordSequence($this->innings2, $this->playOver(1));
        $this->evaluate();

        $chase->last()->delete();
        $this->evaluate();

        $match = $this->scoringMatch->fresh();
        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $match->status);
        $this->assertNull($match->result_type);
    }

    public function test_declared_draw_reads_match_drawn(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);

        $match = app(MatchLifecycleService::class)->declareResult($this->scoringMatch->fresh(), [
            'declare_result_type' => 'draw',
        ]);

        $this->assertSame(MatchResultTypeEnum::DRAW, $match->result_type);
        $this->assertSame('Match drawn', $match->resultSummary());
    }

    public function test_declared_award_is_declared(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);

        $match = app(MatchLifecycleService::class)->declareResult($this->scoringMatch->fresh(), [
            'declare_result_type' => 'award',
            'winner_team_id' => $this->scoringMatch->home_team_id,
        ]);

        $this->assertSame(MatchResultTypeEnum::DECLARED, $match->result_type);
        $this->assertStringEndsWith(' won', (string) $match->resultSummary());
    }
}
