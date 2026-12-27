<?php

namespace Tests\Feature\Post;

use App\Enums\Post\PostStatusEnum;
use App\Jobs\ExtractPostPosterJob;
use App\Jobs\ProcessPostVideoJob;
use App\Models\Post;
use App\Models\User;
use App\Services\Post\PostService;
use App\Services\Post\PostTranscodeService;
use App\Support\Media\MediaDisk;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Concerns\CreatesVideoPosts;
use Tests\TestCase;

class VideoProcessingRecoveryTest extends TestCase
{
    use CreatesVideoPosts;
    use RefreshDatabase;

    private string $bin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(MediaDisk::name());
        Queue::fake();
        Event::fake();
        $this->bin = sys_get_temp_dir().'/tapeya-ffmpeg-'.uniqid();
        File::makeDirectory($this->bin);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->bin);
        parent::tearDown();
    }

    private function processing(array $video = []): Post
    {
        $owner = User::factory()->create(['reels_count' => 3, 'posts_count' => 3]);
        $post = $this->makeVideoPost($owner, [
            'status' => PostStatusEnum::Processing,
            'original_path' => 'posts/videos/original/1/src.mov',
            ...$video,
        ]);
        MediaDisk::put('posts/videos/original/1/src.mov', 'fake-bytes');

        return $post;
    }

    /** Stand-ins that answer the probe, write whatever file is asked for, and record the arguments. */
    private function fakeFfmpeg(array $streams, string $failOn = 'nothing'): void
    {
        $json = json_encode(['streams' => $streams, 'format' => ['duration' => '12.7']]);
        File::put($this->bin.'/ffprobe', "#!/bin/sh\ncat <<'JSON'\n{$json}\nJSON\n");
        File::put($this->bin.'/ffmpeg', "#!/bin/sh\necho \"\$*\" >> {$this->bin}/calls\ncase \"\$*\" in *{$failOn}*) exit 1;; esac\nfor last; do :; done\necho x > \"\$last\"\n");
        chmod($this->bin.'/ffprobe', 0755);
        chmod($this->bin.'/ffmpeg', 0755);
        config(['posts.ffmpeg_path' => $this->bin.'/ffmpeg', 'posts.ffprobe_path' => $this->bin.'/ffprobe']);
    }

    /** @return array<string, array{?string, bool}> */
    public static function transfers(): array
    {
        return [
            'iPhone HLG HDR' => ['arib-std-b67', true],
            'HDR10' => ['smpte2084', true],
            'normal' => ['bt709', false],
            'untagged' => [null, false],
        ];
    }

    #[DataProvider('transfers')]
    public function test_every_source_is_encoded_as_8_bit_and_only_hdr_is_tone_mapped(?string $transfer, bool $toneMapped): void
    {
        $this->fakeFfmpeg([
            ['index' => 0, 'codec_type' => 'video', 'codec_name' => 'hevc', 'width' => 3840, 'height' => 2160, 'color_transfer' => $transfer],
            ['index' => 1, 'codec_type' => 'audio', 'channels' => 4],
            ['index' => 2, 'codec_type' => 'audio', 'codec_name' => 'aac', 'channels' => 2],
        ]);
        $post = $this->processing();

        app(PostTranscodeService::class)->process($post);

        $encodes = array_values(preg_grep('/libx264/', file($this->bin.'/calls')));
        $this->assertCount(2, $encodes);
        foreach ($encodes as $encode) {
            $this->assertStringContainsString(',format=yuv420p -c:a', $encode);
            $this->assertStringContainsString('-map 0:v:0 -map 0:2 ', $encode);
            $this->assertSame($toneMapped, str_contains($encode, 'tonemap=hable'));
        }
        $this->assertSame(PostStatusEnum::Ready, $post->fresh()->status);
    }

    public function test_a_video_without_sound_is_encoded(): void
    {
        $this->fakeFfmpeg([['index' => 0, 'codec_type' => 'video', 'codec_name' => 'h264', 'width' => 720, 'height' => 1280]]);
        $post = $this->processing();

        app(PostTranscodeService::class)->process($post);

        $this->assertSame(PostStatusEnum::Ready, $post->fresh()->status);
    }

    public function test_a_video_that_cannot_be_processed_is_marked_failed_with_the_reason(): void
    {
        $post = $this->processing();

        (new ProcessPostVideoJob($post->id))->failed(new RuntimeException('ffmpeg transcode failed: bad file'));

        $post = $post->fresh(['video', 'user']);
        $this->assertSame(PostStatusEnum::Failed, $post->status);
        $this->assertSame('ffmpeg transcode failed: bad file', $post->video->processing_error);
        $this->assertSame(2, (int) $post->user->reels_count);
    }

    public function test_a_removed_post_stays_removed_when_its_job_fails(): void
    {
        $post = $this->processing(['status' => PostStatusEnum::Removed]);

        (new ProcessPostVideoJob($post->id))->failed(new RuntimeException('x'));

        $this->assertSame(PostStatusEnum::Removed, $post->fresh()->status);
    }

    public function test_a_reprocess_asked_for_mid_encode_does_not_leave_the_video_processing(): void
    {
        $this->fakeFfmpeg([['index' => 0, 'codec_type' => 'video', 'codec_name' => 'h264', 'width' => 720, 'height' => 1280]]);
        $post = $this->processing();
        $this->partialMock(PostService::class)
            ->shouldReceive('markReadyCounters')
            ->once()
            ->andReturnUsing(fn () => Post::query()->whereKey($post->id)->update(['status' => PostStatusEnum::Processing]));

        app(PostTranscodeService::class)->process($post);

        $this->assertSame(PostStatusEnum::Ready, $post->fresh()->status);
        $this->assertTrue((bool) $post->fresh('video')->video->abr_complete);
    }

    public function test_a_reprocess_asked_for_mid_encode_is_survived_when_a_later_rung_fails(): void
    {
        $this->fakeFfmpeg(
            [['index' => 0, 'codec_type' => 'video', 'codec_name' => 'h264', 'width' => 720, 'height' => 1280]],
            failOn: 'processed_720',
        );
        $post = $this->processing();
        $this->partialMock(PostService::class)
            ->shouldReceive('markReadyCounters')
            ->once()
            ->andReturnUsing(fn () => Post::query()->whereKey($post->id)->update(['status' => PostStatusEnum::Processing]));

        app(PostTranscodeService::class)->process($post);

        $this->assertSame(PostStatusEnum::Ready, $post->fresh()->status);
        $this->assertFalse((bool) $post->fresh('video')->video->abr_complete);
    }

    public function test_a_playable_video_stays_online_when_its_reprocess_fails(): void
    {
        $post = $this->processing(['hls_master_path' => 'posts/videos/hls/1/enc/master.m3u8']);
        MediaDisk::put('posts/videos/hls/1/enc/master.m3u8', '#EXTM3U');

        (new ProcessPostVideoJob($post->id))->failed(new RuntimeException('x'));

        $this->assertSame(PostStatusEnum::Ready, $post->fresh()->status);
    }

    public function test_a_video_deleted_while_encoding_is_not_retried(): void
    {
        $this->fakeFfmpeg([['index' => 0, 'codec_type' => 'video', 'codec_name' => 'h264', 'width' => 720, 'height' => 1280]]);
        $post = $this->processing();
        Post::query()->whereKey($post->id)->forceDelete();

        app(PostTranscodeService::class)->process($post);

        $this->assertDatabaseMissing('posts', ['id' => $post->id]);
    }

    public function test_recover_command_restores_reencodes_or_fails_stuck_videos(): void
    {
        $playable = $this->processing(['hls_master_path' => 'posts/videos/hls/9/enc/master.m3u8', 'original_path' => null]);
        MediaDisk::put('posts/videos/hls/9/enc/master.m3u8', '#EXTM3U');
        $encodable = $this->processing();
        $lost = $this->processing(['original_path' => 'posts/videos/original/gone.mov']);
        Post::query()->update(['updated_at' => now()->subDay(), 'published_at' => '2026-08-29 10:00:00']);
        $recent = $this->processing();
        $statuses = fn () => collect([$playable, $encodable, $lost, $recent])->map(fn (Post $p) => $p->fresh()->status->value)->all();

        $this->artisan('posts:recover-stuck-videos', ['--dry-run' => true])
            ->expectsOutputToContain('3 stuck video(s), nothing changed.')
            ->assertSuccessful();
        $this->assertSame(array_fill(0, 4, 'processing'), $statuses());
        Queue::assertNothingPushed();

        $this->artisan('posts:recover-stuck-videos')->assertSuccessful();

        $this->assertSame(['ready', 'processing', 'failed', 'processing'], $statuses());
        Queue::assertPushed(ProcessPostVideoJob::class, 1);
        Queue::assertPushed(fn (ProcessPostVideoJob $job) => $job->postId === $encodable->id);
        Queue::assertPushed(ExtractPostPosterJob::class, 1);
        $this->assertSame('2026-08-29', $playable->fresh()->published_at->toDateString());

        // Naming a post is a deliberate choice, so its age does not matter.
        MediaDisk::delete('posts/videos/original/1/src.mov');
        $this->artisan('posts:recover-stuck-videos', ['--post' => [$recent->id]])->assertSuccessful();
        $this->assertSame(PostStatusEnum::Failed, $recent->fresh()->status);
    }
}
