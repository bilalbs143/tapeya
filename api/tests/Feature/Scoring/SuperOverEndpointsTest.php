<?php

namespace Tests\Feature\Scoring;

use App\Enums\Event\DismissalTypeEnum;
use App\Enums\Event\InningsEndReasonEnum;
use App\Enums\Event\InningsStatusEnum;
use App\Enums\Event\MatchResultTypeEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Events\Scoring\MatchStateUpdated;
use App\Models\Innings;
use App\Models\User;
use App\Services\MatchCompletionService;
use Illuminate\Support\Facades\Event;
use Illuminate\Testing\TestResponse;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\Support\Scoring\ScoresViaApi;
use Tests\TestCase;

/**
 * POST/DELETE /matches/{id}/super-over, POST /matches/{id}/finish-tie, and the locks
 * they put on ball writes (docs/SUPER_OVER.md §7.1–7.2, cases 13, 14, 29, 30, 36, 40, 41).
 */
class SuperOverEndpointsTest extends TestCase
{
    use BuildsScoringMatch;
    use ScoresViaApi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpScoringApi();
        $this->tieTheMatch();
    }

    /** One-over match, 6 runs each: innings 2 ends naturally level → tie_pending. */
    private function tieTheMatch(): void
    {
        $this->scoringMatch->update(['overs' => 1]);
        $sixSingles = array_fill(0, 6, ['runs' => 1, 'runs_off_bat' => 1]);
        $this->recordSequence($this->innings1, $sixSingles);
        $this->recordSequence($this->innings2, $sixSingles);
        app(MatchCompletionService::class)->evaluate($this->scoringMatch->fresh(['innings']));
        $this->assertTrue($this->scoringMatch->fresh()->tie_pending);
    }

    /** @param  array<string, mixed>  $override */
    private function startSuperOver(array $override = [], ?User $as = null): TestResponse
    {
        return $this->actingAs($as ?? $this->organizer, 'api')->postJson(
            "/api/v1/matches/{$this->scoringMatch->id}/super-over",
            array_merge(['balls' => 6, 'batting_first_team_id' => $this->innings2->batting_team_id], $override),
        );
    }

    private function finishTie(): TestResponse
    {
        return $this->actingAsOrganizer()->postJson("/api/v1/matches/{$this->scoringMatch->id}/finish-tie");
    }

    private function removeSuperOver(): TestResponse
    {
        return $this->actingAsOrganizer()->deleteJson("/api/v1/matches/{$this->scoringMatch->id}/super-over");
    }

    private function superOverInnings(int $number): Innings
    {
        return Innings::query()->where('match_id', $this->scoringMatch->id)->where('innings_number', $number)->firstOrFail();
    }

    /** Crease for Super Over innings 3: Team B (players 6, 7) bats, Team A bowls. */
    private function superOverBall(int $bowler = 0): TestResponse
    {
        $this->seedPendingCrease(6, 7, $bowler);

        return $this->postBall([
            'striker_id' => $this->player(6)->id,
            'non_striker_id' => $this->player(7)->id,
            'bowler_id' => $this->player($bowler)->id,
            'runs_off_bat' => 0,
        ], $this->superOverInnings(3));
    }

    // ─── Start ──────────────────────────────────────────────────────────────

    public function test_start_creates_the_round_and_broadcasts(): void
    {
        $this->startSuperOver()
            ->assertOk()
            ->assertJsonPath('data.match.tie_pending', false)
            ->assertJsonPath('data.match.result_type', null)
            ->assertJsonPath('data.match.status', MatchStatusEnum::IN_PROGRESS->value);

        $first = $this->superOverInnings(3);
        $second = $this->superOverInnings(4);
        $this->assertTrue($first->is_super_over);
        $this->assertSame(1, $first->super_over_round);
        $this->assertSame(6, $first->max_balls);
        $this->assertSame(2, $first->max_wickets); // 3-a-side cap
        $this->assertSame((int) $this->innings2->batting_team_id, (int) $first->batting_team_id);
        $this->assertSame((int) $this->innings1->batting_team_id, (int) $second->batting_team_id);
        $this->assertSame(6, $this->scoringMatch->fresh()->super_over_balls);
        $this->assertNull($this->scoringMatch->fresh()->pending_crease);
        Event::assertDispatched(MatchStateUpdated::class);
    }

    public function test_a_retried_start_returns_the_same_round(): void
    {
        $this->startSuperOver()->assertOk();
        $this->startSuperOver()->assertOk();

        $this->assertSame(4, Innings::query()->where('match_id', $this->scoringMatch->id)->count());
    }

    public function test_a_second_scorer_with_another_setup_gets_a_conflict(): void
    {
        $this->startSuperOver()->assertOk();

        $this->startSuperOver(['balls' => 3])->assertStatus(409);
    }

    public function test_start_validates_balls_wickets_and_team(): void
    {
        $this->startSuperOver(['balls' => 13])->assertUnprocessable();
        $this->startSuperOver(['wickets' => 3])->assertUnprocessable();
        $this->startSuperOver(['batting_first_team_id' => 999999])->assertUnprocessable();
        $this->assertTrue($this->scoringMatch->fresh()->tie_pending);
    }

    public function test_only_operators_can_decide(): void
    {
        $stranger = User::factory()->create(['type' => 'user']);

        $this->startSuperOver([], $stranger)->assertForbidden();
        $this->actingAs($stranger, 'api')
            ->postJson("/api/v1/matches/{$this->scoringMatch->id}/finish-tie")
            ->assertForbidden();
    }

    // ─── Finish as Tie ──────────────────────────────────────────────────────

    public function test_finish_tie_completes_and_no_super_over_can_follow(): void
    {
        $this->finishTie()
            ->assertOk()
            ->assertJsonPath('data.match.result_summary', 'Match tied');

        $match = $this->scoringMatch->fresh();
        $this->assertSame(MatchStatusEnum::COMPLETED, $match->status);
        $this->assertSame(MatchResultTypeEnum::TIE, $match->result_type);

        $this->startSuperOver()->assertStatus(409);
        $this->finishTie()->assertStatus(409);
    }

    public function test_knockout_must_play_round_one(): void
    {
        $this->scoringMatch->update(['is_knockout' => true]);

        $this->finishTie()->assertUnprocessable();

        // Round 1 in progress doesn't count as played: it can't be stopped as a tie.
        $this->startSuperOver()->assertOk();
        $this->finishTie()->assertUnprocessable();
        $this->actingAsOrganizer()->getJson("/api/v1/matches/{$this->scoringMatch->id}/match-state")
            ->assertJsonPath('data.super_over.can_finish_tie', false);

        // Once round 1 has ended level, a tie may stand (organizer then declares a winner).
        Innings::query()->where('match_id', $this->scoringMatch->id)->where('is_super_over', true)
            ->update(['status' => 'completed', 'end_reason' => InningsEndReasonEnum::OVERS_BOWLED->value]);
        $this->scoringMatch->update(['tie_pending' => true]);
        $this->finishTie()->assertOk();
    }

    public function test_target_cannot_be_revised_once_scores_are_level(): void
    {
        $this->actingAsOrganizer()
            ->postJson("/api/v1/matches/{$this->scoringMatch->id}/target-revision", ['revised_target' => 5, 'action' => 'continue'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['match']);

        $this->startSuperOver()->assertOk();
        $this->actingAsOrganizer()
            ->postJson("/api/v1/matches/{$this->scoringMatch->id}/target-revision", ['revised_target' => 5, 'action' => 'continue'])
            ->assertUnprocessable();
    }

    public function test_finish_tie_mid_super_over_abandons_open_innings(): void
    {
        $this->startSuperOver()->assertOk();
        $this->superOverBall()->assertCreated();

        $this->finishTie()->assertOk();

        $this->assertSame(InningsEndReasonEnum::SUPER_OVER_ABANDONED, $this->superOverInnings(3)->end_reason);
        $this->assertSame(InningsEndReasonEnum::SUPER_OVER_ABANDONED, $this->superOverInnings(4)->end_reason);
        $this->assertSame('Match tied', $this->scoringMatch->fresh()->resultSummary());

        // The tie is final: no ball can be undone anywhere.
        $this->deleteLastBall($this->superOverInnings(3))->assertStatus(409);
        $this->deleteLastBall($this->innings2)->assertStatus(409);
    }

    // ─── Remove an empty round ──────────────────────────────────────────────

    public function test_an_empty_round_can_be_removed(): void
    {
        $this->startSuperOver()->assertOk();

        $this->removeSuperOver()->assertOk()->assertJsonPath('data.match.tie_pending', true);

        $this->assertSame(2, Innings::query()->where('match_id', $this->scoringMatch->id)->count());
    }

    public function test_a_started_round_cannot_be_removed(): void
    {
        $this->startSuperOver()->assertOk();
        $this->superOverBall()->assertCreated();

        $this->removeSuperOver()->assertStatus(409);
    }

    public function test_removing_with_no_round_conflicts(): void
    {
        $this->removeSuperOver()->assertStatus(409);
    }

    // ─── Locks ──────────────────────────────────────────────────────────────

    public function test_main_innings_balls_lock_once_a_round_exists(): void
    {
        $this->startSuperOver()->assertOk();

        $this->deleteLastBall($this->innings2)->assertStatus(409)->assertJsonPath('message', 'Remove the Super Over first.');
        $lastMainBall = $this->innings1->balls()->get()->last();
        $this->deleteBallById($lastMainBall, $this->innings1)->assertStatus(409);
        $this->actingAsOrganizer()
            ->postJson("/api/v1/matches/{$this->scoringMatch->id}/innings/{$this->innings2->id}/additional-runs", ['runs' => 1])
            ->assertStatus(409);

        $this->removeSuperOver()->assertOk();
        $this->deleteLastBall($this->innings2)->assertOk();
        $this->assertFalse($this->scoringMatch->fresh()->tie_pending);
    }

    public function test_undoing_the_tying_ball_from_the_tie_sheet_reopens_the_chase(): void
    {
        $this->deleteLastBall($this->innings2)->assertOk();

        $match = $this->scoringMatch->fresh();
        $this->assertFalse($match->tie_pending);
        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $match->status);
    }

    // ─── Super Over deliveries ──────────────────────────────────────────────

    public function test_same_bowler_cannot_bowl_consecutive_super_over_overs(): void
    {
        $this->startSuperOver(['balls' => 12])->assertOk();
        for ($i = 0; $i < 6; $i++) {
            $this->superOverBall(bowler: 0)->assertCreated();
        }

        $this->assertValidationFailure($this->superOverBall(bowler: 0)->assertUnprocessable());
        $this->superOverBall(bowler: 1)->assertCreated();
    }

    public function test_a_first_ball_wicket_ending_the_innings_leaves_nothing_pending_for_the_chase(): void
    {
        $this->startSuperOver(['wickets' => 1])->assertOk();
        $this->seedPendingCrease(6, 7, 0);

        $this->postBall([
            'striker_id' => $this->player(6)->id,
            'non_striker_id' => $this->player(7)->id,
            'bowler_id' => $this->player(0)->id,
            'runs_off_bat' => 0,
            'is_wicket' => true,
            'dismissal_type' => DismissalTypeEnum::BOWLED->value,
            'out_player_id' => $this->player(6)->id,
        ], $this->superOverInnings(3))->assertCreated();

        $this->assertSame(InningsStatusEnum::COMPLETED, $this->superOverInnings(3)->status);
        // Without the clear, the not-out opener (player 7) stayed pending into innings 4.
        $this->assertNull($this->scoringMatch->fresh()->pending_crease);
    }
}
