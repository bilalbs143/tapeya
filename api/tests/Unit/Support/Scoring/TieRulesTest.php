<?php

namespace Tests\Unit\Support\Scoring;

use App\Enums\Event\MatchKindEnum;
use App\Models\TournamentMatch;
use App\Support\Scoring\TieRules;
use PHPUnit\Framework\TestCase;

class TieRulesTest extends TestCase
{
    /** @param  array<string, mixed>  $match */
    private function rules(array $match = []): TieRules
    {
        return TieRules::for(new TournamentMatch(array_merge(['kind' => MatchKindEnum::TOURNAMENT], $match)));
    }

    public function test_a_league_fixture_lets_the_scorer_choose(): void
    {
        $this->assertTrue($this->rules()->canFinishAsTie(0));
    }

    public function test_knockout_forces_round_one_only(): void
    {
        $rules = $this->rules(['is_knockout' => true]);

        $this->assertFalse($rules->canFinishAsTie(0));
        $this->assertTrue($rules->canFinishAsTie(1));
    }

    public function test_default_balls_prefer_the_last_round_then_six(): void
    {
        $this->assertSame(TieRules::DEFAULT_SUPER_OVER_BALLS, $this->rules()->defaultBalls());
        $this->assertSame(12, $this->rules(['super_over_balls' => 12])->defaultBalls());
    }
}
