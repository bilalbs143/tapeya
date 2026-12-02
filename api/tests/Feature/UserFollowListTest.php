<?php

namespace Tests\Feature;

use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\User;
use App\Models\UserBlock;
use App\Models\UserFollow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UserFollowListTest extends TestCase
{
    use RefreshDatabase;

    private function activeUser(array $overrides = []): User
    {
        return User::factory()->create(array_merge([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
            'nickname' => 'user_'.uniqid(),
        ], $overrides));
    }

    public function test_guest_cannot_list_followers_or_following(): void
    {
        $user = $this->activeUser();

        $this->getJson("/api/v1/users/{$user->id}/followers")->assertUnauthorized();
        $this->getJson("/api/v1/users/{$user->id}/following")->assertUnauthorized();
    }

    public function test_followers_list_newest_first_with_viewer_following_flags(): void
    {
        $viewer = $this->activeUser(['nickname' => 'viewer_one']);
        $subject = $this->activeUser(['nickname' => 'subject_one']);
        $older = $this->activeUser(['nickname' => 'older_fan', 'followers_count' => 3]);
        $newer = $this->activeUser(['nickname' => 'newer_fan', 'followers_count' => 9]);

        UserFollow::query()->create([
            'follower_id' => $older->id,
            'followed_user_id' => $subject->id,
        ]);
        UserFollow::query()->create([
            'follower_id' => $newer->id,
            'followed_user_id' => $subject->id,
        ]);
        UserFollow::query()->create([
            'follower_id' => $viewer->id,
            'followed_user_id' => $newer->id,
        ]);

        $response = $this->actingAs($viewer, 'api')
            ->getJson("/api/v1/users/{$subject->id}/followers?per_page=20")
            ->assertOk()
            ->assertJsonPath('data.has_more', false);

        $ids = collect($response->json('data.items'))->pluck('id')->all();
        $this->assertSame([$newer->id, $older->id], $ids);
        $this->assertTrue($response->json('data.items.0.is_following'));
        $this->assertFalse($response->json('data.items.1.is_following'));
        $this->assertSame('newer_fan', $response->json('data.items.0.nickname'));
    }

    public function test_following_list_returns_people_subject_follows(): void
    {
        $viewer = $this->activeUser();
        $subject = $this->activeUser();
        $a = $this->activeUser(['nickname' => 'followed_a']);
        $b = $this->activeUser(['nickname' => 'followed_b']);

        UserFollow::query()->create([
            'follower_id' => $subject->id,
            'followed_user_id' => $a->id,
        ]);
        UserFollow::query()->create([
            'follower_id' => $subject->id,
            'followed_user_id' => $b->id,
        ]);

        $ids = $this->actingAs($viewer, 'api')
            ->getJson("/api/v1/users/{$subject->id}/following")
            ->assertOk()
            ->json('data.items.*.id');

        $this->assertEqualsCanonicalizing([$a->id, $b->id], $ids);
    }

    public function test_followers_cursor_paginates(): void
    {
        $viewer = $this->activeUser();
        $subject = $this->activeUser();

        $fans = [];
        for ($i = 0; $i < 3; $i++) {
            $fan = $this->activeUser(['nickname' => "fan_{$i}_".uniqid()]);
            UserFollow::query()->create([
                'follower_id' => $fan->id,
                'followed_user_id' => $subject->id,
            ]);
            $fans[] = $fan;
        }

        $first = $this->actingAs($viewer, 'api')
            ->getJson("/api/v1/users/{$subject->id}/followers?per_page=2")
            ->assertOk()
            ->assertJsonPath('data.has_more', true)
            ->assertJsonPath('data.per_page', 2);

        $this->assertCount(2, $first->json('data.items'));
        $cursor = $first->json('data.next_cursor');
        $this->assertNotEmpty($cursor);

        $second = $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/users/'.$subject->id.'/followers?'.http_build_query([
                'per_page' => 2,
                'cursor' => $cursor,
            ]))
            ->assertOk();

        $this->assertCount(1, $second->json('data.items'));
        $this->assertFalse($second->json('data.has_more'));
        $allIds = array_merge($first->json('data.items.*.id'), $second->json('data.items.*.id'));
        $this->assertEqualsCanonicalizing(array_map(fn (User $u) => $u->id, $fans), $allIds);
    }

    public function test_blocked_users_are_hidden_from_followers(): void
    {
        $viewer = $this->activeUser();
        $subject = $this->activeUser();
        $blocked = $this->activeUser(['nickname' => 'blocked_fan']);
        $visible = $this->activeUser(['nickname' => 'visible_fan']);

        UserFollow::query()->create([
            'follower_id' => $blocked->id,
            'followed_user_id' => $subject->id,
        ]);
        UserFollow::query()->create([
            'follower_id' => $visible->id,
            'followed_user_id' => $subject->id,
        ]);
        UserBlock::query()->create([
            'blocker_id' => $viewer->id,
            'blocked_user_id' => $blocked->id,
        ]);

        $ids = $this->actingAs($viewer, 'api')
            ->getJson("/api/v1/users/{$subject->id}/followers")
            ->assertOk()
            ->json('data.items.*.id');

        $this->assertSame([$visible->id], $ids);
    }
}
