<?php

namespace Tests\Feature\Scoring;

use App\Enums\Event\InningsStatusEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Models\Ball;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\Support\Scoring\ScoresViaApi;
use Tests\TestCase;

/** The app resends a ball when the reply is lost; the same ball must never count twice. */
class BallRetryTest extends TestCase
{
    use BuildsScoringMatch;
    use ScoresViaApi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpScoringApi();
    }

    public function test_the_same_ball_sent_twice_is_saved_once(): void
    {
        $payload = $this->baseBallPayload(['runs_off_bat' => 4, 'client_key' => 'ball-1']);
        $first = $this->postBall($payload)->assertCreated()->json('data.ball.id');

        $this->postBall($payload)
            ->assertOk()
            ->assertJsonPath('data.ball.id', $first)
            ->assertJsonPath('data.match_state.active_innings.total_runs', 4);

        $this->assertSame(1, $this->innings1->balls()->count());
    }

    public function test_identical_balls_with_different_keys_both_count(): void
    {
        $this->postBall($this->baseBallPayload(['runs_off_bat' => 4, 'client_key' => 'ball-1']))->assertCreated();
        $this->postBall($this->baseBallPayload(['runs_off_bat' => 4, 'client_key' => 'ball-2']))
            ->assertCreated()
            ->assertJsonPath('data.match_state.active_innings.total_runs', 8);
    }

    public function test_apps_that_send_no_key_still_save_every_ball(): void
    {
        $this->postBall($this->baseBallPayload(['runs_off_bat' => 4]))->assertCreated();
        $this->postBall($this->baseBallPayload(['runs_off_bat' => 4]))->assertCreated();

        $this->assertSame(2, $this->innings1->balls()->count());
    }

    public function test_a_deleted_ball_stays_deleted_when_it_is_resent(): void
    {
        $first = $this->baseBallPayload(['runs_off_bat' => 4, 'client_key' => 'ball-1']);
        $second = $this->baseBallPayload(['runs_off_bat' => 2, 'client_key' => 'ball-2']);
        $id = $this->postBall($first)->assertCreated()->json('data.ball.id');
        $this->postBall($second)->assertCreated();

        $this->deleteBallById(Ball::query()->findOrFail($id))->assertOk();
        $this->deleteLastBall()->assertOk();

        foreach ([$first, $second] as $payload) {
            $this->postBall($payload)
                ->assertOk()
                ->assertJsonPath('data.ball', null)
                ->assertJsonPath('data.match_state.active_innings.total_runs', 0);
        }
        $this->assertSame(0, $this->innings1->balls()->count());
    }

    public function test_additional_runs_sent_twice_are_added_once(): void
    {
        $this->postBall($this->baseBallPayload())->assertCreated();
        $url = "/api/v1/matches/{$this->scoringMatch->id}/innings/{$this->innings1->id}/additional-runs";
        $id = $this->actingAsOrganizer()->postJson($url, ['runs' => 3, 'client_key' => 'award-1'])
            ->assertCreated()->json('data.ball.id');

        $this->actingAsOrganizer()->postJson($url, ['runs' => 3, 'client_key' => 'award-1'])
            ->assertOk()
            ->assertJsonPath('data.ball.id', $id)
            ->assertJsonPath('data.match_state.active_innings.total_runs', 3);
    }

    public function test_resending_the_ball_that_finished_the_match_is_not_an_error(): void
    {
        $payload = $this->baseBallPayload(['client_key' => 'last-ball']);
        $id = $this->postBall($payload)->assertCreated()->json('data.ball.id');
        $this->innings1->update(['status' => InningsStatusEnum::COMPLETED]);
        $this->scoringMatch->update(['status' => MatchStatusEnum::COMPLETED]);

        $this->postBall($payload)->assertOk()->assertJsonPath('data.ball.id', $id);
    }
}
