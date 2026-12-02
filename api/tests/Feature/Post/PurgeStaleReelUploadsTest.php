<?php

namespace Tests\Feature\Post;

use App\Enums\Post\PostStatusEnum;
use App\Jobs\CleanupPostMediaJob;
use App\Models\Post;
use App\Models\User;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesVideoPosts;
use Tests\TestCase;

class PurgeStaleReelUploadsTest extends TestCase
{
    use CreatesVideoPosts;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        Queue::fake();
    }

    public function test_removes_only_old_shells_without_an_original(): void
    {
        $user = User::factory()->create();
        $stale = $this->shell($user, hoursIdle: 30);
        $fresh = $this->shell($user, hoursIdle: 2);
        $storedButStuck = $this->shell($user, hoursIdle: 30, originalPath: 'posts/videos/original/x.mp4');
        $ready = $this->makeVideoPost($user, ['status' => PostStatusEnum::Ready]);
        Post::query()->whereKey($ready->id)->update(['updated_at' => now()->subDays(3)]);

        $this->artisan('posts:purge-stale-uploads')->assertSuccessful();

        $this->assertDatabaseMissing('posts', ['id' => $stale->id]);
        $this->assertDatabaseHas('posts', ['id' => $fresh->id]);
        $this->assertDatabaseHas('posts', ['id' => $storedButStuck->id]);
        $this->assertDatabaseHas('posts', ['id' => $ready->id]);
        Queue::assertPushed(CleanupPostMediaJob::class, 1);
    }

    public function test_dry_run_deletes_nothing(): void
    {
        $stale = $this->shell(User::factory()->create(), hoursIdle: 30);

        $this->artisan('posts:purge-stale-uploads --dry-run')
            ->expectsOutputToContain('Would purge 1 abandoned')
            ->assertSuccessful();

        $this->assertDatabaseHas('posts', ['id' => $stale->id]);
    }

    public function test_removes_stale_multipart_temp_dirs_and_keeps_active_ones(): void
    {
        $root = storage_path('app/tmp/reels-multipart/999999');
        $old = $root.'/old-upload';
        $active = $root.'/active-upload';
        File::ensureDirectoryExists($old);
        File::ensureDirectoryExists($active);
        File::put($old.'/part_00001', 'x');
        touch($old, now()->subHours(30)->getTimestamp());

        try {
            $this->artisan('posts:purge-stale-uploads')->assertSuccessful();

            $this->assertDirectoryDoesNotExist($old);
            $this->assertDirectoryExists($active);
        } finally {
            File::deleteDirectory($root);
        }
    }

    private function shell(User $user, int $hoursIdle, ?string $originalPath = null): Post
    {
        $post = $this->makeVideoPost($user, [
            'status' => PostStatusEnum::Uploading,
            'published_at' => null,
            'original_path' => $originalPath,
        ]);
        Post::query()->whereKey($post->id)->update(['updated_at' => now()->subHours($hoursIdle)]);

        return $post;
    }
}
