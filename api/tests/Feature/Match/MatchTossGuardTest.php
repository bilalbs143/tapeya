<?php

namespace Tests\Feature\Match;

use App\Enums\Event\MatchStatusEnum;
use App\Models\Innings;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\TestCase;

class MatchTossGuardTest extends TestCase
{
    use BuildsScoringMatch;

    private function tossUrl(): string
    {
        return "/api/v1/matches/{$this->scoringMatch->id}/toss";
    }

    private function resetToScheduled(): void
    {
        Innings::query()->where('match_id', $this->scoringMatch->id)->delete();
        $this->scoringMatch->update([
            'status' => MatchStatusEnum::SCHEDULED->value,
            'toss_winner_team_id' => null,
            'chose_to_bat_or_bowl' => null,
        ]);
    }

    public function test_toss_is_rejected_once_the_match_is_in_progress(): void
    {
        $this->setUpScoringMatch();

        $this->actingAs($this->organizer, 'api')
            ->patchJson($this->tossUrl(), [
                'winning_team_id' => $this->scoringMatch->away_team_id,
                'chose_to_bat_or_bowl' => 'bat',
            ])
            ->assertStatus(409);

        $this->scoringMatch->refresh();
        $this->assertSame(MatchStatusEnum::IN_PROGRESS, $this->scoringMatch->status);
        $this->assertSame((int) $this->scoringMatch->home_team_id, (int) $this->scoringMatch->toss_winner_team_id);
    }

    public function test_scheduled_match_records_toss_and_creates_innings(): void
    {
        $this->setUpScoringMatch();
        $this->resetToScheduled();

        $this->actingAs($this->organizer, 'api')
            ->patchJson($this->tossUrl(), [
                'winning_team_id' => $this->scoringMatch->away_team_id,
                'chose_to_bat_or_bowl' => 'bat',
            ])
            ->assertOk();

        $first = Innings::query()->where('match_id', $this->scoringMatch->id)->where('innings_number', 1)->firstOrFail();
        $this->assertSame((int) $this->scoringMatch->away_team_id, (int) $first->batting_team_id);
    }

    public function test_toss_can_be_corrected_before_the_first_ball_and_realigns_innings(): void
    {
        $this->setUpScoringMatch();
        $this->resetToScheduled();

        $this->actingAs($this->organizer, 'api')
            ->patchJson($this->tossUrl(), [
                'winning_team_id' => $this->scoringMatch->home_team_id,
                'chose_to_bat_or_bowl' => 'bat',
            ])
            ->assertOk();

        $this->scoringMatch->update(['pending_crease' => ['next_batter_id' => 1]]);

        $this->actingAs($this->organizer, 'api')
            ->patchJson($this->tossUrl(), [
                'winning_team_id' => $this->scoringMatch->home_team_id,
                'chose_to_bat_or_bowl' => 'bowl',
            ])
            ->assertOk();

        $innings = Innings::query()->where('match_id', $this->scoringMatch->id)->orderBy('innings_number')->get();
        $this->assertCount(2, $innings);
        $this->assertSame((int) $this->scoringMatch->away_team_id, (int) $innings[0]->batting_team_id);
        $this->assertSame((int) $this->scoringMatch->home_team_id, (int) $innings[1]->batting_team_id);
        $this->assertNull($this->scoringMatch->fresh()->pending_crease);
    }

    public function test_toss_cannot_be_corrected_after_a_ball_is_recorded(): void
    {
        $this->setUpScoringMatch();
        $this->scoringMatch->update(['status' => MatchStatusEnum::TOSS_DONE->value]);
        $this->recordBall($this->innings1, [
            'striker_id' => $this->player(0)->id,
            'non_striker_id' => $this->player(1)->id,
            'bowler_id' => $this->player(4)->id,
            'runs_off_bat' => 1,
        ]);

        $this->actingAs($this->organizer, 'api')
            ->patchJson($this->tossUrl(), [
                'winning_team_id' => $this->scoringMatch->away_team_id,
                'chose_to_bat_or_bowl' => 'bat',
            ])
            ->assertStatus(409);
    }
}
