<?php

namespace Tests\Feature\QuickMatch;

use App\Models\Team;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class QuickMatchSavedTeamTest extends TestCase
{
    use RefreshDatabase;

    private function activeUser(array $attrs = []): User
    {
        return User::factory()->create(array_merge(['type' => 'user', 'status' => 'active'], $attrs));
    }

    /** @return array<string, mixed> */
    private function payload(array $home, array $away): array
    {
        return [
            'overs' => 5,
            'players_per_side' => 2,
            'home' => $home + ['players' => [
                ['name' => 'Ali Khan', 'phone' => '+923001111111'],
                ['name' => 'Bilal Shah', 'phone' => '+923001111112'],
            ]],
            'away' => $away + ['players' => [
                ['name' => 'Hamza Iqbal', 'phone' => '+923002222222'],
                ['name' => 'Sara Ahmed', 'phone' => '+923003333333'],
            ]],
        ];
    }

    public function test_typed_sides_are_ad_hoc_and_hidden_from_club_search_but_listed_in_my_teams(): void
    {
        $owner = $this->activeUser();
        $club = Team::create(['name' => 'Street Club', 'code' => 'STC', 'user_id' => $owner->id, 'created_by' => $owner->id]);

        $this->actingAs($owner, 'api')
            ->postJson('/api/v1/quick-matches', $this->payload(['name' => 'Street Kings'], ['name' => 'Street Hawks']))
            ->assertCreated();

        $kingsCode = Team::query()->where('name', 'Street Kings')->value('code');
        $hawksCode = Team::query()->where('name', 'Street Hawks')->value('code');
        $this->assertSame(3, strlen((string) $kingsCode));
        $this->assertSame(3, strlen((string) $hawksCode));
        $this->assertNotSame($kingsCode, $hawksCode);
        $this->assertTrue(Team::query()->where('name', 'Street Kings')->value('is_ad_hoc'));
        $this->assertFalse((bool) $club->fresh()->is_ad_hoc);

        $clubSearch = $this->actingAs($owner, 'api')->getJson('/api/v1/teams?search=street')->assertOk();
        $this->assertSame(['Street Club'], collect($clubSearch->json('data'))->pluck('name')->all());

        $mine = $this->actingAs($owner, 'api')->getJson('/api/v1/teams?mine=1&search=street')->assertOk();
        $this->assertEqualsCanonicalizing(
            ['Street Club', 'Street Hawks', 'Street Kings'],
            collect($mine->json('data'))->pluck('name')->all()
        );
        $this->assertTrue(collect($mine->json('data'))->firstWhere('name', 'Street Kings')['is_ad_hoc']);
    }

    public function test_rematch_with_saved_team_ids_reuses_both_teams(): void
    {
        $owner = $this->activeUser();
        $first = $this->actingAs($owner, 'api')
            ->postJson('/api/v1/quick-matches', $this->payload(['name' => 'Kings'], ['name' => 'Hawks']))
            ->assertCreated();
        $homeId = $first->json('data.home_team.id');
        $awayId = $first->json('data.away_team.id');
        $teamsBefore = Team::query()->count();

        $this->actingAs($owner, 'api')
            ->postJson('/api/v1/quick-matches', $this->payload(['team_id' => $homeId], ['team_id' => $awayId]))
            ->assertCreated()
            ->assertJsonPath('data.home_team.id', $homeId)
            ->assertJsonPath('data.away_team.id', $awayId);

        $this->assertSame($teamsBefore, Team::query()->count());
    }

    public function test_someone_elses_team_cannot_be_used(): void
    {
        $owner = $this->activeUser();
        $other = $this->activeUser();
        $theirs = Team::create(['name' => 'Theirs', 'code' => 'THR', 'user_id' => $other->id, 'created_by' => $other->id]);

        $this->actingAs($owner, 'api')
            ->postJson('/api/v1/quick-matches', $this->payload(['team_id' => $theirs->id], ['name' => 'Hawks']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['home.team_id']);
    }

    public function test_ad_hoc_short_code_retries_when_the_preferred_code_is_taken(): void
    {
        $owner = $this->activeUser();
        // "Lions" prefers LIO — occupy it so the new side must take the next candidate.
        Team::create(['name' => 'Existing Lions', 'code' => 'LIO', 'user_id' => $owner->id, 'created_by' => $owner->id]);

        $this->actingAs($owner, 'api')
            ->postJson('/api/v1/quick-matches', $this->payload(['name' => 'Lions'], ['name' => 'Hawks']))
            ->assertCreated();

        $code = (string) Team::query()->where('name', 'Lions')->value('code');
        $this->assertSame(3, strlen($code));
        $this->assertNotSame('LIO', $code);
        $this->assertSame(3, strlen((string) Team::query()->where('name', 'Hawks')->value('code')));
    }

    public function test_attaching_an_ad_hoc_team_to_a_tournament_promotes_it_to_a_club(): void
    {
        $owner = $this->activeUser();
        $team = Team::create([
            'name' => 'Kings', 'code' => 'KNG', 'user_id' => $owner->id, 'created_by' => $owner->id, 'is_ad_hoc' => true,
        ]);
        $tournament = Tournament::create([
            'organizer_id' => $owner->id,
            'tournament_name' => 'Promo Cup',
            'tournament_type' => 'open_tournament',
            'venue_name' => 'Ground',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-20',
            'number_of_teams' => 4,
            'city' => 'Lahore',
        ]);

        $this->actingAs($owner, 'api')
            ->postJson("/api/v1/tournaments/{$tournament->id}/teams", ['team_ids' => [$team->id]])
            ->assertOk();

        $this->assertFalse($team->fresh()->is_ad_hoc);
    }
}
