<?php

namespace Tests\Unit\Services\Scoring;

use App\Enums\Event\DismissalTypeEnum;
use App\Enums\Event\InningsEndReasonEnum;
use App\Enums\Event\InningsStatusEnum;
use App\Enums\Event\MatchResultTypeEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Enums\Event\PenaltyTeamEnum;
use App\Models\TournamentMatch;
use App\Services\InningsLifecycleService;
use App\Services\InningsStatsService;
use App\Services\MatchCompletionService;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\TestCase;

/**
 * Level scores and Super Over rounds in {@see MatchCompletionService} (docs/SUPER_OVER.md §7.1).
 */
class SuperOverCompletionTest extends TestCase
{
    use BuildsScoringMatch;

    /** @return list<array<string, int>> */
    private function balls(int $count, int $runs): array
    {
        return array_fill(0, $count, ['runs' => $runs, 'runs_off_bat' => $runs]);
    }

    private function evaluate(): TournamentMatch
    {
        app(MatchCompletionService::class)->evaluate($this->scoringMatch->fresh(['innings']));

        return $this->scoringMatch->fresh();
    }

    /** One-over match, both sides 6 — innings 2 ends naturally on the last ball. */
    private function playTiedMatch(): TournamentMatch
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->recordSequence($this->innings1, $this->balls(6, 1));
        $this->recordSequence($this->innings2, $this->balls(6, 1));

        return $this->evaluate();
    }

    // ─── Main innings level ─────────────────────────────────────────────────

    public function test_natural_level_finish_waits_for_the_scorer(): void
    {
        $match = $this->playTiedMatch();

        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $match->status);
        $this->assertTrue($match->tie_pending);
        $this->assertNull($match->winning_team_id);
        $this->assertNull($match->result_type);
        $this->assertSame(InningsStatusEnum::COMPLETED, $this->innings2->fresh()->status);
        $this->assertSame('Scores level — Super Over pending', $match->resultSummary());
    }

    public function test_knockout_level_finish_waits_for_the_scorer(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->scoringMatch->update(['is_knockout' => true]);
        $this->recordSequence($this->innings1, $this->balls(6, 1));
        $this->recordSequence($this->innings2, $this->balls(6, 1));

        $this->assertTrue($this->evaluate()->tie_pending);
    }

    public function test_level_innings_cut_short_completes_as_a_tie(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->recordSequence($this->innings1, $this->balls(6, 1));
        $this->evaluate();
        $this->recordSequence($this->innings2, $this->balls(3, 2));

        app(InningsLifecycleService::class)->endInnings($this->scoringMatch->fresh(), $this->innings2->fresh(), [
            'end_reason' => InningsEndReasonEnum::RAIN->value,
        ]);

        $match = $this->scoringMatch->fresh();
        $this->assertSame(MatchStatusEnum::COMPLETED, $match->status);
        $this->assertFalse($match->tie_pending);
        $this->assertSame(MatchResultTypeEnum::TIE, $match->result_type);
    }

    public function test_undoing_the_tying_ball_clears_tie_pending(): void
    {
        $this->setUpScoringMatch(overs: 1, playersPerSide: 11);
        $this->recordSequence($this->innings1, $this->balls(6, 1));
        $chase = $this->recordSequence($this->innings2, $this->balls(6, 1));
        $this->evaluate();

        $chase->last()->delete();
        $match = $this->evaluate();

        $this->assertFalse($match->tie_pending);
        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $match->status);
        $this->assertSame(InningsStatusEnum::IN_PROGRESS, $this->innings2->fresh()->status);
    }

    public function test_a_finished_tie_stays_finished(): void
    {
        $this->playTiedMatch();
        $this->scoringMatch->update([
            'status' => MatchStatusEnum::COMPLETED,
            'tie_pending' => false,
            'result_type' => MatchResultTypeEnum::TIE,
        ]);

        $match = $this->evaluate();

        $this->assertSame(MatchStatusEnum::COMPLETED, $match->status);
        $this->assertFalse($match->tie_pending);
        $this->assertSame('Match tied', $match->resultSummary());
    }

    // ─── Super Over rounds ──────────────────────────────────────────────────

    public function test_super_over_chase_wins_on_the_stored_target(): void
    {
        $this->playTiedMatch();
        [$first, $second] = $this->addSuperOverRound();
        $this->recordSequence($first, $this->balls(6, 1));
        $this->evaluate();

        $this->assertSame(7, $second->fresh()->target);

        $this->recordSequence($second, [['runs' => 4, 'runs_off_bat' => 4], ['runs' => 4, 'runs_off_bat' => 4]]);
        $match = $this->evaluate();

        $this->assertSame(MatchStatusEnum::COMPLETED, $match->status);
        $this->assertFalse($match->tie_pending);
        $this->assertSame(MatchResultTypeEnum::SUPER_OVER, $match->result_type);
        $this->assertSame((int) $second->batting_team_id, (int) $match->winning_team_id);
        $this->assertNull($match->win_by_runs);
        $this->assertNull($match->win_by_wickets);
        $this->assertSame('Match tied (Team A won the Super Over)', $match->resultSummary());
    }

    public function test_super_over_defending_side_wins(): void
    {
        $this->playTiedMatch();
        [$first, $second] = $this->addSuperOverRound();
        $this->recordSequence($first, $this->balls(6, 1));
        $this->recordSequence($second, $this->balls(6, 0));

        $match = $this->evaluate();

        $this->assertSame(MatchResultTypeEnum::SUPER_OVER, $match->result_type);
        $this->assertSame((int) $first->batting_team_id, (int) $match->winning_team_id);
    }

    public function test_super_over_chase_cut_short_is_a_tie_not_a_super_over_win(): void
    {
        $this->playTiedMatch();
        [$first, $second] = $this->addSuperOverRound();
        $this->recordSequence($first, $this->balls(6, 1));
        $this->evaluate();
        $this->recordSequence($second, $this->balls(2, 0));

        app(InningsLifecycleService::class)->endInnings($this->scoringMatch->fresh(), $second->fresh(), [
            'end_reason' => InningsEndReasonEnum::RAIN->value,
        ]);

        $match = $this->scoringMatch->fresh();
        $this->assertSame(MatchStatusEnum::COMPLETED, $match->status);
        $this->assertSame(MatchResultTypeEnum::TIE, $match->result_type);
        $this->assertNull($match->winning_team_id);
        $this->assertSame('Match tied', $match->resultSummary());
    }

    public function test_super_over_innings_ends_on_its_own_wicket_limit(): void
    {
        $this->playTiedMatch();
        [$first, $second] = $this->addSuperOverRound(wickets: 2);
        $out = fn (int $p) => ['is_wicket' => true, 'dismissal_type' => DismissalTypeEnum::BOWLED->value, 'out_player_id' => $this->player($p)->id];
        $this->recordSequence($first, [['runs' => 4, 'runs_off_bat' => 4], $out(0), $out(1)]);

        $this->evaluate();

        $this->assertSame(InningsStatusEnum::COMPLETED, $first->fresh()->status);
        $this->assertSame(5, $second->fresh()->target);
    }

    public function test_tied_super_over_asks_again_and_round_two_decides(): void
    {
        $this->playTiedMatch();
        [$first, $second] = $this->addSuperOverRound();
        $this->recordSequence($first, $this->balls(6, 1));
        $this->recordSequence($second, $this->balls(6, 1));

        $match = $this->evaluate();
        $this->assertTrue($match->tie_pending);
        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $match->status);

        [$third, $fourth] = $this->addSuperOverRound(round: 2);
        $this->scoringMatch->update(['tie_pending' => false]);
        $this->recordSequence($third, $this->balls(6, 2));
        $this->recordSequence($fourth, $this->balls(6, 1));

        $match = $this->evaluate();
        $this->assertSame(MatchResultTypeEnum::SUPER_OVER, $match->result_type);
        $this->assertSame((int) $third->batting_team_id, (int) $match->winning_team_id);
    }

    public function test_undoing_the_deciding_super_over_ball_reopens_and_clears_motm(): void
    {
        $this->playTiedMatch();
        [$first, $second] = $this->addSuperOverRound();
        $this->recordSequence($first, $this->balls(6, 1));
        $chase = $this->recordSequence($second, [['runs' => 6, 'runs_off_bat' => 6], ['runs' => 4, 'runs_off_bat' => 4]]);
        $this->evaluate();
        $this->scoringMatch->update(['player_of_match_user_id' => $this->player(0)->id]);

        $chase->last()->delete();
        $match = $this->evaluate();

        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $match->status);
        $this->assertNull($match->winning_team_id);
        $this->assertNull($match->result_type);
        $this->assertNull($match->player_of_match_user_id);
        $this->assertSame(InningsStatusEnum::IN_PROGRESS, $second->fresh()->status);
    }

    public function test_abandoned_super_over_tie_is_final(): void
    {
        $this->playTiedMatch();
        [$first] = $this->addSuperOverRound();
        $this->recordSequence($first, $this->balls(2, 1));
        $first->update(['status' => InningsStatusEnum::COMPLETED, 'end_reason' => InningsEndReasonEnum::SUPER_OVER_ABANDONED]);
        $this->scoringMatch->update([
            'status' => MatchStatusEnum::COMPLETED,
            'tie_pending' => false,
            'result_type' => MatchResultTypeEnum::TIE,
        ]);

        $match = $this->evaluate();

        $this->assertSame(MatchStatusEnum::COMPLETED, $match->status);
        $this->assertSame(MatchResultTypeEnum::TIE, $match->result_type);
    }

    public function test_main_innings_penalties_never_reach_a_super_over(): void
    {
        $this->playTiedMatch();
        [$first] = $this->addSuperOverRound();
        // Team A bowled innings 2 and was awarded 5 penalty runs: credited to Team A's main innings only.
        $this->recordBall($this->innings2, [
            'over' => 1, 'penalty_runs' => 5, 'penalty_team' => PenaltyTeamEnum::BOWLING->value,
        ]);
        $match = $this->scoringMatch->fresh(['innings.balls']);
        $mainA = $match->innings->firstWhere('innings_number', 1);
        $soB = $match->innings->firstWhere('innings_number', 3);
        $soA = $match->innings->firstWhere('innings_number', 4);

        $this->assertSame(5, InningsStatsService::crossInningsPenaltyRuns($match, $mainA));
        $this->assertSame(0, InningsStatsService::crossInningsPenaltyRuns($match, $soA));
        $this->assertSame(0, InningsStatsService::crossInningsPenaltyRuns($match, $soB));
        $this->assertSame((int) $first->id, (int) $soB->id);
    }
}
