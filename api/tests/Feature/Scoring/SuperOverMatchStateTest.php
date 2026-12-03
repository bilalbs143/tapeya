<?php

namespace Tests\Feature\Scoring;

use App\Models\Innings;
use App\Services\Broadcast\GraphicContextBuilder;
use App\Services\LiveScoreFeedService;
use App\Services\MatchCompletionService;
use App\Services\MatchStateService;
use App\Services\SuperOver\SuperOverService;
use Tests\Support\Scoring\BuildsScoringMatch;
use Tests\TestCase;

/**
 * Match state, live feed and graphics on a level match and during a Super Over
 * (docs/SUPER_OVER.md §7.3, §7.5; case 26): any even innings is a chase, never just innings 2.
 */
class SuperOverMatchStateTest extends TestCase
{
    use BuildsScoringMatch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpScoringMatch(overs: 1, playersPerSide: 3);
        $sixSingles = array_fill(0, 6, ['runs' => 1, 'runs_off_bat' => 1]);
        $this->recordSequence($this->innings1, $sixSingles);
        $this->recordSequence($this->innings2, $sixSingles);
        $this->evaluate();
    }

    private function evaluate(): void
    {
        app(MatchCompletionService::class)->evaluate($this->scoringMatch->fresh(['innings']));
    }

    /** @return array<string, mixed> */
    private function state(): array
    {
        return app(MatchStateService::class)->build($this->scoringMatch->fresh());
    }

    /** Round 1 with Super Over innings 3 (Team B, 6 runs) complete; innings 4 is the chase. */
    private function playFirstSuperOverInnings(): Innings
    {
        [$first, $second] = app(SuperOverService::class)
            ->start($this->scoringMatch, 6, null, (int) $this->innings2->batting_team_id)
            ->all();
        $this->recordSequence($first, array_fill(0, 6, ['runs' => 1, 'runs_off_bat' => 1]));
        $this->evaluate();

        return $second;
    }

    public function test_tie_pending_exposes_the_decision(): void
    {
        $state = $this->state();

        $this->assertTrue($state['tie_pending']);
        $this->assertNull($state['super_over']);
        $this->assertSame(1, $state['tie_decision']['next_round']);
        $this->assertTrue($state['tie_decision']['can_finish_tie']);
        $this->assertSame(6, $state['tie_decision']['default_balls']);
        $this->assertSame(2, $state['tie_decision']['default_wickets']);
        $this->assertSame(2, $state['tie_decision']['max_wickets']);
        $this->assertSame((int) $this->innings2->batting_team_id, (int) $state['tie_decision']['default_batting_first_team_id']);
    }

    public function test_first_super_over_innings_is_not_a_chase(): void
    {
        app(SuperOverService::class)->start($this->scoringMatch, 3, 1, (int) $this->innings2->batting_team_id);

        $state = $this->state();
        $active = $state['active_innings'];

        $this->assertFalse($state['tie_pending']);
        $this->assertNull($state['tie_decision']);
        $this->assertSame(3, $active['innings_number']);
        $this->assertTrue($active['is_super_over']);
        $this->assertSame(3, $active['max_balls']);
        $this->assertSame(1, $active['max_wickets']);
        $this->assertNull($active['target']);
        $this->assertSame(1, $state['super_over']['round']);
        $this->assertSame((int) $this->innings2->batting_team_id, (int) $state['super_over']['batting_first_team_id']);
        $this->assertSame([], $state['super_over']['banned_batter_ids']);
    }

    public function test_super_over_chase_has_its_own_target_and_balls(): void
    {
        $chase = $this->playFirstSuperOverInnings();

        $active = $this->state()['active_innings'];

        $this->assertSame($chase->id, $active['innings_id']);
        $this->assertSame(7, $active['target']);
        $this->assertSame(7, $active['runs_to_win']);
        $this->assertSame(6, $active['balls_remaining']);
        $this->assertSame(7, $chase->fresh()->target);
    }

    public function test_live_feed_reads_the_super_over_chase(): void
    {
        $this->playFirstSuperOverInnings();

        $feed = app(LiveScoreFeedService::class)->summarise($this->scoringMatch->fresh());

        $this->assertSame(4, $feed['active_innings']['innings_number']);
        $this->assertTrue($feed['active_innings']['is_super_over']);
        $this->assertSame(7, $feed['active_innings']['target']);
        $this->assertCount(4, $feed['innings']);
    }

    public function test_graphics_badge_the_super_over_and_keep_it_out_of_charts(): void
    {
        $this->playFirstSuperOverInnings();

        $context = app(GraphicContextBuilder::class)->build($this->scoringMatch->fresh());

        $this->assertTrue($context['is_super_over']);
        $this->assertSame(4, $context['innings_number']);
        $this->assertSame('Super Over', $context['at_stage_mirror']['innings_label']);
        $this->assertNotContains(3, array_column($context['innings_chart'], 'innings_number'));
    }
}
