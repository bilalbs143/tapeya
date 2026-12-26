<?php

namespace Tests\Feature\Scoring;

use App\Enums\Event\PenaltyReasonEnum;
use App\Models\MatchBreak;
use Illuminate\Testing\TestResponse;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\Support\Scoring\ScoresViaApi;
use Tests\TestCase;

class MatchBreakTest extends TestCase
{
    use BuildsScoringMatch;
    use ScoresViaApi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpScoringApi();
    }

    public function test_an_open_break_shows_in_the_match_state_until_ended(): void
    {
        $id = $this->startBreak('rain_stop')->json('data.break.id');
        $this->state()->assertJsonPath('data.active_break.id', $id)
            ->assertJsonPath('data.active_break.label', 'Rain Stopped Play');

        $url = "/api/v1/matches/{$this->scoringMatch->id}/breaks/{$id}";
        $this->actingAsOrganizer()->patchJson($url)->assertOk();
        $this->state()->assertJsonPath('data.active_break', null);
        $this->actingAsOrganizer()->patchJson($url)->assertConflict();
    }

    public function test_a_new_break_ends_the_open_one(): void
    {
        $first = $this->startBreak('lunch')->json('data.break.id');
        $second = $this->startBreak('rain_stop')->json('data.break.id');

        $this->assertNotNull(MatchBreak::query()->find($first)->ended_at);
        $this->state()->assertJsonPath('data.active_break.id', $second);
    }

    public function test_the_next_ball_ends_the_break_but_a_penalty_does_not(): void
    {
        $id = $this->startBreak('tea')->json('data.break.id');

        $this->postBall($this->baseBallPayload([
            'penalty_runs' => 5,
            'penalty_team' => 'batting',
            'penalty_reason' => PenaltyReasonEnum::values()[0],
        ]))->assertCreated()->assertJsonPath('data.match_state.active_break.id', $id);

        $this->postBall($this->baseBallPayload(['runs_off_bat' => 1]))
            ->assertCreated()
            ->assertJsonPath('data.match_state.active_break', null);
        $this->assertNotNull(MatchBreak::query()->find($id)->ended_at);
    }

    private function startBreak(string $type): TestResponse
    {
        return $this->actingAsOrganizer()
            ->postJson("/api/v1/matches/{$this->scoringMatch->id}/breaks", ['break_type' => $type])
            ->assertCreated();
    }

    private function state(): TestResponse
    {
        return $this->actingAsOrganizer()
            ->getJson("/api/v1/matches/{$this->scoringMatch->id}/match-state")
            ->assertOk();
    }
}
