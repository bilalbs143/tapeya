<?php

namespace Tests\Feature\Scoring;

use App\Enums\Event\DismissalTypeEnum;
use App\Enums\Event\InningsStatusEnum;
use App\Enums\Event\PenaltyReasonEnum;
use App\Models\Ball;
use App\Models\Innings;
use App\Services\InningsStatsService;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\Support\Scoring\ScoresViaApi;
use Tests\TestCase;

/**
 * Corrections and awards made mid-innings, sent the way the scoring desk sends them:
 * the next ball must still save, and totals, extras and free hits must stay right.
 */
class ScoringCorrectionsTest extends TestCase
{
    use BuildsScoringMatch;
    use ScoresViaApi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpScoringApi();
    }

    public function test_scoring_continues_after_deleting_a_middle_ball(): void
    {
        $this->score(['runs_off_bat' => 2]);
        $middle = $this->score(['runs_off_bat' => 4]);
        $this->score(['runs_off_bat' => 2]);
        $this->deleteBallById($middle)->assertOk();

        $this->postBall($this->baseBallPayload(['runs_off_bat' => 6]))
            ->assertCreated()
            ->assertJsonPath('data.match_state.active_innings.total_runs', 10);

        $this->assertSame([[0, 1, 2], [0, 2, 2], [0, 3, 6]], $this->positions());
    }

    public function test_correcting_a_ball_moves_later_balls_to_the_right_over(): void
    {
        $first = $this->score();
        for ($i = 0; $i < 5; $i++) {
            $this->score();
        }
        $this->seedBowler();
        $this->score(['runs_off_bat' => 2]);

        // The first ball was a wide after all, so the over needed one more delivery.
        $this->patchBall(['is_wide' => true, 'runs_off_bat' => 0, 'extra_runs' => 0], $first)->assertOk();

        $this->assertSame([0, 7, 2], $this->positions()[6]);
    }

    public function test_a_fair_ball_can_be_corrected_to_a_no_ball(): void
    {
        $ball = $this->score(['runs_off_bat' => 2]);

        $this->patchBall($this->edit(['is_no_ball' => true, 'runs_off_bat' => 2]), $ball)
            ->assertOk()
            ->assertJsonPath('data.ball.runs', 3)
            ->assertJsonPath('data.ball.no_ball_runs_type', 'from_bat');
    }

    public function test_an_overthrow_wide_can_be_corrected_to_runs_off_the_bat(): void
    {
        $ball = $this->score(['overthrow_delivery_type' => 'wide', 'extra_runs' => 2]);

        $this->patchBall($this->edit(['runs_off_bat' => 4]), $ball)
            ->assertOk()
            ->assertJsonPath('data.ball.is_wide', false)
            ->assertJsonPath('data.ball.runs', 4);
    }

    public function test_penalty_runs_can_be_corrected_without_losing_team_or_reason(): void
    {
        $ball = $this->score(['penalty_runs' => 5, 'penalty_team' => 'bowling', 'penalty_reason' => $this->penaltyReason()]);

        $this->patchBall(['penalty_runs' => 1], $ball)
            ->assertOk()
            ->assertJsonPath('data.ball.penalty_runs', 1)
            ->assertJsonPath('data.ball.penalty_team', 'bowling');
    }

    public function test_byes_off_a_no_ball_are_counted_once(): void
    {
        $this->score(['is_no_ball' => true, 'no_ball_type' => 'over_footed', 'no_ball_runs_type' => 'bye', 'extra_runs' => 2]);

        $innings = Innings::query()->findOrFail($this->innings1->id);
        $stats = app(InningsStatsService::class)->compute($innings->balls()->get(), []);

        $this->assertSame(3, $stats['total_runs']);
        $this->assertSame(3, $stats['extras_breakdown']['total']);
        $this->assertSame(1, $stats['extras_breakdown']['no_balls']);
        $this->assertSame(2, $stats['extras_breakdown']['byes']);
        $this->assertSame(1, $stats['bowling'][0]['runs']);
    }

    public function test_a_match_still_opens_after_its_target_is_revised(): void
    {
        $this->innings1->update(['status' => InningsStatusEnum::COMPLETED]);
        $second = $this->innings2 ?? $this->scoringMatch->innings()->where('innings_number', 2)->first();
        $second->update(['status' => InningsStatusEnum::IN_PROGRESS]);

        $this->actingAsOrganizer()
            ->postJson("/api/v1/matches/{$this->scoringMatch->id}/target-revision", ['revised_target' => 700, 'action' => 'continue'])
            ->assertOk()
            ->assertJsonPath('data.match.revised_target', 700);

        $this->actingAsOrganizer()->getJson("/api/v1/matches/{$this->scoringMatch->id}")->assertOk();
        $this->assertNotNull($this->scoringMatch->fresh()->revised_target_at->toIso8601String());
    }

    public function test_byes_off_a_no_ball_can_be_corrected(): void
    {
        $ball = $this->score(['is_no_ball' => true, 'no_ball_type' => 'over_footed', 'no_ball_runs_type' => 'bye', 'extra_runs' => 2]);

        $this->actingAsOrganizer()->getJson("/api/v1/matches/{$this->scoringMatch->id}/scorecard")
            ->assertJsonPath('data.innings.0.balls.0.no_ball_runs_type', 'bye');

        $this->patchBall($this->edit(['is_no_ball' => true, 'extra_runs' => 3]), $ball)->assertJsonPath('data.ball.runs', 4);
        // How older apps send the same correction.
        $this->patchBall($this->edit(['is_no_ball' => true, 'runs_off_bat' => 1]), $ball)
            ->assertJsonPath('data.ball.runs', 2)
            ->assertJsonPath('data.ball.runs_off_bat', 0);
    }

    public function test_free_hit_survives_a_penalty_award(): void
    {
        $this->score(['is_no_ball' => true, 'no_ball_type' => 'over_footed', 'no_ball_runs_type' => 'from_bat']);
        $this->score(['penalty_runs' => 5, 'penalty_team' => 'batting', 'penalty_reason' => $this->penaltyReason()]);

        $this->assertTrue($this->score()->is_free_hit);
        $this->assertFalse($this->score()->is_free_hit);
    }

    public function test_an_injured_batter_can_retire_while_a_free_hit_is_pending(): void
    {
        $this->score(['is_no_ball' => true, 'no_ball_type' => 'over_footed', 'no_ball_runs_type' => 'from_bat']);
        $this->score([
            'is_wicket' => true,
            'dismissal_type' => DismissalTypeEnum::RETIRED_HURT->value,
            'out_player_id' => $this->player(0)->id,
        ]);
        $this->seedPendingCrease(2, 1, 6);

        $this->assertTrue($this->score(['striker_id' => $this->player(2)->id])->is_free_hit);

        // The replacement is bowled and the injured batter comes back: batting again, not retired.
        $this->score([
            'striker_id' => $this->player(2)->id,
            'is_wicket' => true,
            'dismissal_type' => DismissalTypeEnum::BOWLED->value,
            'out_player_id' => $this->player(2)->id,
        ]);
        $this->seedPendingCrease(0, 1, 6);
        $this->score();

        $stats = app(InningsStatsService::class)->compute($this->innings1->balls()->get(), []);
        $this->assertNull($stats['batting_by_id'][$this->player(0)->id]['dismissal_type']);
        $this->assertSame([$this->player(2)->id], $stats['dismissed_ids']);
    }

    public function test_correcting_a_ball_to_a_no_ball_makes_the_next_ball_a_free_hit(): void
    {
        $first = $this->score();
        $second = $this->score();

        $this->patchBall($this->edit(['is_no_ball' => true]), $first)->assertOk();
        $this->assertTrue($second->fresh()->is_free_hit);

        $this->patchBall($this->edit([]), $first)->assertOk();
        $this->assertFalse($second->fresh()->is_free_hit);
        $this->assertNull($first->fresh()->no_ball_type);
    }

    public function test_runs_completed_before_a_run_out_on_a_wide_are_wides(): void
    {
        $ball = $this->score([
            'is_wide' => true,
            'is_wicket' => true,
            'dismissal_type' => DismissalTypeEnum::RUN_OUT->value,
            'out_player_id' => $this->player(0)->id,
            'fielder_id' => $this->player(6)->id,
            'runout_extra_runs' => 1,
            'runout_run_type' => 'from_bat',
        ]);

        $this->assertSame([2, 0], [$ball->runs, $ball->runs_off_bat]);
    }

    public function test_the_survivor_faces_the_next_over_when_a_wicket_ends_one(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->score();
        }
        $response = $this->postBall($this->baseBallPayload([
            'is_wicket' => true,
            'dismissal_type' => DismissalTypeEnum::BOWLED->value,
            'out_player_id' => $this->player(0)->id,
        ]))->assertCreated();

        $response->assertJsonPath('data.match_state.vacant_end', 'non_striker');
        $response->assertJsonPath('data.match_state.active_innings.striker.id', $this->player(1)->id);
        $response->assertJsonPath('data.match_state.needs_new_bowler', true);
    }

    public function test_mankad_keeps_the_scorers_choice_not_to_count_the_ball(): void
    {
        $ball = $this->score([
            'is_wicket' => true,
            'dismissal_type' => DismissalTypeEnum::MANKAD->value,
            'out_player_id' => $this->player(1)->id,
            'fielder_id' => $this->player(6)->id,
            'dont_count_ball' => true,
        ]);

        $this->assertFalse($ball->isLegalDelivery());
    }

    /** @param  array<string, mixed>  $overrides */
    private function score(array $overrides = []): Ball
    {
        $response = $this->postBall($this->baseBallPayload($overrides));
        $response->assertCreated();

        return Ball::query()->findOrFail((int) $response->json('data.ball.id'));
    }

    /** The scoring desk's Edit Ball body: every delivery flag, then the change. */
    private function edit(array $change): array
    {
        return [
            'is_wide' => false, 'is_no_ball' => false, 'is_bye' => false, 'is_leg_bye' => false,
            'runs_off_bat' => 0, 'extra_runs' => 0, 'shot_position' => null, ...$change,
        ];
    }

    private function seedBowler(): void
    {
        $this->seedPendingCrease(0, 1, 7);
    }

    private function penaltyReason(): string
    {
        return PenaltyReasonEnum::cases()[0]->value;
    }

    /** @return list<array{int, int, int}> over, ball in over, runs */
    private function positions(): array
    {
        return Ball::query()->where('innings_id', $this->innings1->id)
            ->orderBy('over')->orderBy('ball_in_over')->orderBy('id')->get()
            ->map(fn (Ball $b) => [$b->over, $b->ball_in_over, $b->runs])->all();
    }
}
