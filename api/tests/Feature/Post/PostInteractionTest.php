<?php

namespace Tests\Feature\Post;

use App\Enums\Post\PostStatusEnum;
use App\Models\Post;
use App\Models\PostComment;
use App\Models\User;
use App\Models\UserFollow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesVideoPosts;
use Tests\TestCase;

class PostInteractionTest extends TestCase
{
    use CreatesVideoPosts;
    use RefreshDatabase;

    private function readyReel(User $owner): Post
    {
        return $this->makeVideoPost($owner, [
            'body' => 'Ready reel',
            'status' => PostStatusEnum::Ready,
            'published_at' => now(),
            'ready_at' => now(),
        ]);
    }

    public function test_user_can_like_and_unlike_reel(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $reel = $this->readyReel($owner);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', true)
            ->assertJsonPath('data.likes_count', 1);

        $this->actingAs($viewer, 'api')
            ->deleteJson('/api/v1/posts/'.$reel->id.'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', false)
            ->assertJsonPath('data.likes_count', 0);
    }

    public function test_repeat_likes_and_saves_count_once(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $post = $this->readyReel($owner);
        $comment = PostComment::query()->create(['post_id' => $post->id, 'user_id' => $owner->id, 'body' => 'Nice']);
        $this->actingAs($viewer, 'api');

        foreach ([1, 2] as $tap) {
            $this->postJson("/api/v1/posts/{$post->id}/like")->assertOk()->assertJsonPath('data.likes_count', 1);
            $this->postJson("/api/v1/posts/{$post->id}/save")->assertOk()->assertJsonPath('data.saves_count', 1);
            $this->postJson("/api/v1/posts/{$post->id}/comments/{$comment->id}/like")
                ->assertOk()
                ->assertJsonPath('data.likes_count', 1);
        }

        $this->assertDatabaseMissing('post_comment_likes', ['comment_id' => $comment->id, 'created_at' => null]);
    }

    public function test_user_can_save_share_and_list_comments_on_posts_routes(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $post = $this->readyReel($owner);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$post->id.'/save')
            ->assertOk()
            ->assertJsonPath('data.saved', true);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$post->id.'/share', ['channel' => 'copy_link'])
            ->assertOk()
            ->assertJsonPath('data.shares_count', 1);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$post->id.'/comments', ['body' => 'Looks good'])
            ->assertCreated()
            ->assertJsonPath('data.body', 'Looks good');

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/posts/'.$post->id.'/comments')
            ->assertOk()
            ->assertJsonPath('data.items.0.body', 'Looks good');
    }

    public function test_user_can_comment_and_reply_one_level(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $reel = $this->readyReel($owner);

        $top = $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', ['body' => 'Great shot'])
            ->assertCreated()
            ->json('data');

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', [
                'body' => 'Agreed',
                'parent_id' => $top['id'],
            ])
            ->assertCreated()
            ->assertJsonPath('data.parent_id', $top['id']);

        $nestedParent = PostComment::query()->where('parent_id', $top['id'])->first();

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', [
                'body' => 'Too deep',
                'parent_id' => $nestedParent->id,
            ])
            ->assertJsonPath('type', 'VALIDATION_ERROR');
    }

    public function test_comment_pagination_is_stable_when_created_at_ties(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $reel = $this->readyReel($owner);
        $tiedAt = now()->subMinute();

        foreach (range(1, 5) as $i) {
            $comment = PostComment::query()->create([
                'post_id' => $reel->id,
                'user_id' => $viewer->id,
                'body' => "Comment {$i}",
            ]);
            $comment->forceFill([
                'created_at' => $tiedAt,
                'updated_at' => $tiedAt,
            ])->save();
        }

        $reel->forceFill(['comments_count' => 5])->save();

        $page1 = $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/posts/'.$reel->id.'/comments?page=1&per_page=2')
            ->assertOk()
            ->json('data');

        $page2 = $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/posts/'.$reel->id.'/comments?page=2&per_page=2')
            ->assertOk()
            ->json('data');

        $page3 = $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/posts/'.$reel->id.'/comments?page=3&per_page=2')
            ->assertOk()
            ->json('data');

        $ids = collect([$page1['items'], $page2['items'], $page3['items']])
            ->flatten(1)
            ->pluck('id')
            ->all();

        $this->assertCount(5, $ids);
        $this->assertSame($ids, array_values(array_unique($ids)));
        $this->assertSame(array_values(collect($ids)->sortDesc()->values()->all()), $ids);
    }

    public function test_deleting_parent_comment_cascades_replies_and_recounts(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $reel = $this->readyReel($owner);

        $top = $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', ['body' => 'Parent'])
            ->assertCreated()
            ->json('data');

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', [
                'body' => 'Reply A',
                'parent_id' => $top['id'],
            ])
            ->assertCreated();

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', [
                'body' => 'Reply B',
                'parent_id' => $top['id'],
            ])
            ->assertCreated();

        $this->assertSame(3, $reel->fresh()->comments_count);

        $this->actingAs($viewer, 'api')
            ->deleteJson('/api/v1/posts/'.$reel->id.'/comments/'.$top['id'])
            ->assertOk();

        $this->assertSame(0, $reel->fresh()->comments_count);
        $this->assertSame(0, PostComment::query()->where('post_id', $reel->id)->count());
        $this->assertSame(3, PostComment::withTrashed()->where('post_id', $reel->id)->count());
    }

    public function test_following_feed_only_shows_followed_creators(): void
    {
        $viewer = User::factory()->create();
        $followed = User::factory()->create();
        $other = User::factory()->create();

        UserFollow::query()->create([
            'follower_id' => $viewer->id,
            'followed_user_id' => $followed->id,
        ]);

        $this->readyReel($followed)->update(['body' => 'From followed']);
        $this->readyReel($other)->update(['body' => 'From stranger']);

        $response = $this->actingAs($viewer, 'api')->getJson('/api/v1/reels/feed/following');

        $response->assertOk();
        $captions = collect($response->json('data.items'))->pluck('body')->all();
        $this->assertContains('From followed', $captions);
        $this->assertNotContains('From stranger', $captions);
    }

    public function test_reels_feed_carries_on_after_the_opened_reel(): void
    {
        $viewer = User::factory()->create();
        $owner = User::factory()->create();
        // Newest first. The middle three share a publish time, so only the id orders them.
        $reels = collect([1, 2, 2, 2, 3])
            ->map(fn (int $minutes) => $this->readyReel($owner)->forceFill(['published_at' => now()->subMinutes($minutes)]))
            ->each(fn (Post $reel) => $reel->save())
            ->sortBy([['published_at', 'desc'], ['id', 'desc']])
            ->pluck('id')
            ->values();
        $page = fn (array $query) => $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/reels/feed?'.http_build_query($query))
            ->assertOk();
        $ids = fn ($response) => collect($response->json('data.items'))->pluck('id')->all();

        $first = $page(['after' => $reels[1], 'per_page' => 2]);
        $this->assertSame([$reels[2], $reels[3]], $ids($first));

        // The cursor wins from page two on, so sending both keeps going down the feed.
        $second = $page(['after' => $reels[1], 'per_page' => 2, 'cursor' => $first->json('data.next_cursor')]);
        $this->assertSame([$reels[4]], $ids($second));
        $this->assertFalse($second->json('data.has_more'));
    }

    public function test_reels_feed_starts_at_the_top_after_a_reel_that_is_not_in_it(): void
    {
        $viewer = User::factory()->create();
        $listed = $this->readyReel($viewer);
        $unlisted = $this->readyReel($viewer);
        $unlisted->update(['status' => PostStatusEnum::Removed]);

        foreach ([$unlisted->id, 999999, 'x'] as $after) {
            $this->actingAs($viewer, 'api')
                ->getJson('/api/v1/reels/feed?after='.$after)
                ->assertOk()
                ->assertJsonPath('data.items.0.id', $listed->id);
        }

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/reels/feed?after='.$listed->id)
            ->assertOk()
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.has_more', false);
    }

    public function test_user_can_report_reel_once(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $reel = $this->readyReel($owner);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/report', [
                'reason' => 'spam',
                'details' => 'Looks like spam',
            ])
            ->assertOk()
            ->assertJsonPath('data.reported', true)
            ->assertJsonPath('data.reports_count', 1);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/report', [
                'reason' => 'spam',
            ])
            ->assertOk()
            ->assertJsonPath('data.already_reported', true)
            ->assertJsonPath('data.reports_count', 1);
    }

    public function test_user_can_like_and_unlike_comment_idempotently(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $other = User::factory()->create();
        $reel = $this->readyReel($owner);

        $comment = $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments', ['body' => 'Like me'])
            ->assertCreated()
            ->assertJsonPath('data.liked', false)
            ->assertJsonPath('data.likes_count', 0)
            ->json('data');

        $this->actingAs($other, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments/'.$comment['id'].'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', true)
            ->assertJsonPath('data.likes_count', 1);

        // Idempotent re-like does not double-count.
        $this->actingAs($other, 'api')
            ->postJson('/api/v1/posts/'.$reel->id.'/comments/'.$comment['id'].'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', true)
            ->assertJsonPath('data.likes_count', 1);

        $this->actingAs($other, 'api')
            ->getJson('/api/v1/posts/'.$reel->id.'/comments')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $comment['id'])
            ->assertJsonPath('data.items.0.liked', true)
            ->assertJsonPath('data.items.0.likes_count', 1);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/posts/'.$reel->id.'/comments')
            ->assertOk()
            ->assertJsonPath('data.items.0.liked', false)
            ->assertJsonPath('data.items.0.likes_count', 1);

        $this->actingAs($other, 'api')
            ->deleteJson('/api/v1/posts/'.$reel->id.'/comments/'.$comment['id'].'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', false)
            ->assertJsonPath('data.likes_count', 0);

        $this->actingAs($other, 'api')
            ->deleteJson('/api/v1/posts/'.$reel->id.'/comments/'.$comment['id'].'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', false)
            ->assertJsonPath('data.likes_count', 0);

        $this->assertSame(0, PostComment::query()->findOrFail($comment['id'])->likes_count);
    }

    public function test_comment_like_rejects_cross_post_comment(): void
    {
        $owner = User::factory()->create();
        $viewer = User::factory()->create();
        $postA = $this->readyReel($owner);
        $postB = $this->readyReel($owner);

        $comment = $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$postA->id.'/comments', ['body' => 'On A'])
            ->assertCreated()
            ->json('data');

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$postA->id.'/comments/'.$comment['id'].'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', true)
            ->assertJsonPath('data.likes_count', 1);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$postB->id.'/comments/'.$comment['id'].'/like')
            ->assertNotFound();

        $reply = $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$postA->id.'/comments', [
                'body' => 'Reply',
                'parent_id' => $comment['id'],
            ])
            ->assertCreated()
            ->json('data');

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/posts/'.$postA->id.'/comments/'.$reply['id'].'/like')
            ->assertOk()
            ->assertJsonPath('data.liked', true)
            ->assertJsonPath('data.likes_count', 1);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/posts/'.$postA->id.'/comments/'.$comment['id'].'/replies')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $reply['id'])
            ->assertJsonPath('data.items.0.liked', true)
            ->assertJsonPath('data.items.0.likes_count', 1);
    }
}
