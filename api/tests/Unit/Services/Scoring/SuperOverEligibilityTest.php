<?php

namespace Tests\Unit\Services\Scoring;

use App\Enums\Event\DismissalTypeEnum;
use App\Models\Innings;
use App\Services\SuperOver\SuperOverEligibility;
use Illuminate\Support\Facades\DB;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\TestCase;

/**
 * Super Over player rules (docs/SUPER_OVER.md §3.3, §4; cases 7, 35, 41).
 */
class SuperOverEligibilityTest extends TestCase
{
    use BuildsScoringMatch;

    private SuperOverEligibility $rules;

    protected function setUp(): void
    {
        parent::setUp();
        $this->rules = app(SuperOverEligibility::class);
        $this->setUpScoringMatch(overs: 1, playersPerSide: 3);
    }

    /** @param  list<int>  $players  indexes into $this->players */
    private function setXi(int $teamId, array $players): void
    {
        DB::table('match_players')->insert(array_map(fn (int $p) => [
            'match_id' => $this->scoringMatch->id,
            'team_id' => $teamId,
            'user_id' => $this->player($p)->id,
            'created_at' => now(),
            'updated_at' => now(),
        ], $players));
    }

    /** @return array<string, int> */
    private function delivery(int $striker, int $nonStriker, int $bowler, int $over = 0): array
    {
        return [
            'striker_id' => $this->player($striker)->id,
            'non_striker_id' => $this->player($nonStriker)->id,
            'bowler_id' => $this->player($bowler)->id,
            'over' => $over,
        ];
    }

    private function check(Innings $innings, array $delivery): ?string
    {
        return $this->rules->deliveryError($this->scoringMatch->fresh(), $innings, $delivery, $innings->balls()->get());
    }

    public function test_main_innings_are_not_checked(): void
    {
        $this->assertNull($this->check($this->innings1, $this->delivery(0, 1, 6)));
    }

    public function test_current_xi_swaps_in_substitutes(): void
    {
        $teamA = (int) $this->innings1->batting_team_id;
        $this->setXi($teamA, [0, 1, 2]);
        DB::table('match_substitutes')->insert([
            'match_id' => $this->scoringMatch->id,
            'innings_id' => $this->innings1->id,
            'replaced_player_id' => $this->player(2)->id,
            'substitute_player_id' => $this->player(3)->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $xi = $this->rules->currentXi($this->scoringMatch, $teamA);

        $this->assertEqualsCanonicalizing(
            [$this->player(0)->id, $this->player(1)->id, $this->player(3)->id],
            $xi,
        );
    }

    public function test_players_outside_the_xi_are_refused(): void
    {
        [, $second] = $this->addSuperOverRound();
        $this->setXi((int) $this->innings1->batting_team_id, [0, 1]);
        $this->setXi((int) $this->innings2->batting_team_id, [6, 7]);

        $this->assertNull($this->check($second, $this->delivery(0, 1, 6)));
        $this->assertNotNull($this->check($second, $this->delivery(0, 2, 6)));
        $this->assertNotNull($this->check($second, $this->delivery(0, 1, 5)));
    }

    public function test_round_two_bans_dismissed_batters_and_previous_bowlers(): void
    {
        [, $round1Second] = $this->addSuperOverRound();
        // Team A bats second in round 1: player 0 is out, bowled by player 6.
        $this->recordSequence($round1Second, [
            ['is_wicket' => true, 'dismissal_type' => DismissalTypeEnum::BOWLED->value, 'out_player_id' => $this->player(0)->id],
        ]);
        [, $round2Second] = $this->addSuperOverRound(round: 2);

        $this->assertStringContainsString('dismissed', $this->check($round2Second, $this->delivery(0, 1, 7)));
        $this->assertStringContainsString('bowler', $this->check($round2Second, $this->delivery(2, 1, 6)));
        $this->assertNull($this->check($round2Second, $this->delivery(2, 1, 7)));
    }

    public function test_previous_overs_bowler_cannot_bowl_the_next(): void
    {
        [$first] = $this->addSuperOverRound(balls: 12);
        $this->recordSequence($first, array_fill(0, 6, ['bowler_id' => $this->player(0)->id]));

        $this->assertNotNull($this->check($first, $this->delivery(6, 7, 0, over: 1)));
        $this->assertNull($this->check($first, $this->delivery(6, 7, 1, over: 1)));
        $this->assertNull($this->check($first, $this->delivery(6, 7, 0, over: 0)));
    }
}
