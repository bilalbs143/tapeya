<?php

namespace Tests\Feature\Match;

use App\Enums\Event\MatchKindEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\QuickMatch\CreatesQuickMatch;
use Tests\TestCase;

class MyMatchListTest extends TestCase
{
    use CreatesQuickMatch;
    use RefreshDatabase;

    private function activeUser(array $attrs = []): User
    {
        return User::factory()->create(array_merge([
            'type' => 'user',
            'status' => 'active',
        ], $attrs));
    }

    /**
     * @return array{tournament: Tournament, match: TournamentMatch}
     */
    private function tournamentFixture(User $organizer, array $matchAttrs = []): array
    {
        $tournament = Tournament::create([
            'organizer_id' => $organizer->id,
            'tournament_name' => 'Dhaka Premier League',
            'short_name' => 'DPL',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Mirpur',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addDays(14)->toDateString(),
            'number_of_teams' => 2,
            'city' => 'Dhaka',
        ]);

        $home = Team::create([
            'name' => 'Abahani',
            'code' => 'ABA'.uniqid(),
            'user_id' => $organizer->id,
            'created_by' => $organizer->id,
        ]);
        $away = Team::create([
            'name' => 'Mohammedan',
            'code' => 'MOH'.uniqid(),
            'user_id' => $organizer->id,
            'created_by' => $organizer->id,
        ]);

        $match = TournamentMatch::create(array_merge([
            'kind' => MatchKindEnum::TOURNAMENT,
            'tournament_id' => $tournament->id,
            'home_team_id' => $home->id,
            'away_team_id' => $away->id,
            'match_date' => now()->toDateString(),
            'match_time' => '15:00:00',
            'venue_name' => 'Mirpur',
            'players_per_side' => 11,
            'overs' => 20,
            'status' => MatchStatusEnum::SCHEDULED->value,
        ], $matchAttrs));

        return ['tournament' => $tournament, 'match' => $match];
    }

    public function test_guest_cannot_list_my_matches(): void
    {
        $this->getJson('/api/v1/my-matches?all=1')->assertUnauthorized();
    }

    public function test_lists_owned_quick_and_staffed_tournament_fixtures(): void
    {
        $organizer = $this->activeUser();
        $stranger = $this->activeUser();

        $quick = $this->createQuickMatch($organizer);
        $fixture = $this->tournamentFixture($organizer);
        $other = $this->tournamentFixture($stranger);

        $ids = $this->actingAs($organizer, 'api')
            ->getJson('/api/v1/my-matches?all=1')
            ->assertOk()
            ->json('data.*.id');

        $this->assertContains($quick->id, $ids);
        $this->assertContains($fixture['match']->id, $ids);
        $this->assertNotContains($other['match']->id, $ids);

        $tournamentRow = collect($this->actingAs($organizer, 'api')
            ->getJson('/api/v1/my-matches?all=1')
            ->json('data'))
            ->firstWhere('id', $fixture['match']->id);

        $this->assertSame(MatchKindEnum::TOURNAMENT->value, $tournamentRow['kind']);
        $this->assertSame('DPL', $tournamentRow['tournament']['short_name']);
        $this->assertTrue($tournamentRow['can_operate']);
        $this->assertFalse($tournamentRow['is_owner']);
        $this->assertNull($tournamentRow['toss_winner_team_id']);
    }

    public function test_broadcast_staff_sees_tournament_fixtures(): void
    {
        $organizer = $this->activeUser();
        $staff = $this->activeUser();
        $fixture = $this->tournamentFixture($organizer);
        $fixture['tournament']->broadcasters()->attach($staff->id);

        $ids = $this->actingAs($staff, 'api')
            ->getJson('/api/v1/my-matches?all=1')
            ->assertOk()
            ->json('data.*.id');

        $this->assertContains($fixture['match']->id, $ids);
    }

    public function test_stranger_does_not_see_others_tournament_or_quick_matches(): void
    {
        $organizer = $this->activeUser();
        $stranger = $this->activeUser();

        $quick = $this->createQuickMatch($organizer);
        $fixture = $this->tournamentFixture($organizer);

        $ids = $this->actingAs($stranger, 'api')
            ->getJson('/api/v1/my-matches?all=1')
            ->assertOk()
            ->json('data.*.id');

        $this->assertSame([], $ids);
        $this->assertNotContains($quick->id, $ids);
        $this->assertNotContains($fixture['match']->id, $ids);
    }

    public function test_status_filter_applies(): void
    {
        $organizer = $this->activeUser();
        $scheduled = $this->tournamentFixture($organizer);
        $live = $this->tournamentFixture($organizer, [
            'status' => MatchStatusEnum::IN_PROGRESS->value,
            'toss_winner_team_id' => $scheduled['match']->home_team_id,
            'chose_to_bat_or_bowl' => 'bat',
        ]);

        $ids = $this->actingAs($organizer, 'api')
            ->getJson('/api/v1/my-matches?all=1&status=scheduled')
            ->assertOk()
            ->json('data.*.id');

        $this->assertContains($scheduled['match']->id, $ids);
        $this->assertNotContains($live['match']->id, $ids);
    }
}
