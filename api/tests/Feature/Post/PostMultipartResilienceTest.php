<?php

namespace Tests\Feature\Post;

use App\Enums\Post\PostStatusEnum;
use App\Jobs\ExtractPostPosterJob;
use App\Jobs\ProcessPostVideoJob;
use App\Models\Post;
use App\Models\User;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Mockery;
use RuntimeException;
use Tests\Concerns\CreatesVideoPosts;
use Tests\TestCase;

/**
 * Reel multipart upload must survive what phones do on bad networks: lost responses,
 * duplicate retries, expired sessions and flaky storage writes.
 */
class PostMultipartResilienceTest extends TestCase
{
    use CreatesVideoPosts;
    use RefreshDatabase;

    private const MP4_HEAD = "\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2";

    private User $user;

    private Post $reel;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        Storage::fake(config('filesystems.media_disk'));
        Queue::fake();
        Event::fake();

        $this->user = User::factory()->create();
        $this->reel = $this->makeVideoPost($this->user, [
            'status' => PostStatusEnum::Uploading,
            'published_at' => null,
        ]);
    }

    public function test_repeat_complete_returns_the_reel_without_reprocessing(): void
    {
        $uploadId = $this->initAndSendParts();

        $this->complete($uploadId)->assertOk()->assertJsonPath('data.status', 'processing');
        $path = $this->reel->refresh()->videoRaw('original_path');

        // Client lost the first 200 and retries — must succeed, not 422 (which used to delete the reel).
        $this->complete($uploadId)
            ->assertOk()
            ->assertJsonPath('data.id', $this->reel->id)
            ->assertJsonPath('data.status', 'processing');

        $this->assertSame($path, $this->reel->refresh()->videoRaw('original_path'));
        Queue::assertPushed(ProcessPostVideoJob::class, 1);
        Queue::assertPushed(ExtractPostPosterJob::class, 1);
    }

    public function test_complete_finishes_publish_when_original_stored_but_status_still_uploading(): void
    {
        $uploadId = $this->initAndSendParts();
        // Crash between the storage write and markOriginalUploaded.
        $this->reel->fillVideo(['original_path' => 'posts/videos/original/'.$this->reel->id.'/x.mp4']);

        $this->complete($uploadId)->assertOk()->assertJsonPath('data.status', 'processing');

        Queue::assertPushed(ProcessPostVideoJob::class, 1);
        $this->assertDirectoryDoesNotExist($this->tmpDir($uploadId));
    }

    public function test_unknown_upload_id_is_reported_as_expired_session(): void
    {
        $ghost = '6f1c2b8e-4b4a-4c39-9d43-1a2b3c4d5e6f';

        $this->sendPart($ghost, 1, self::MP4_HEAD)
            ->assertStatus(422)
            ->assertJsonPath('type', 'UPLOAD_SESSION_EXPIRED');

        $this->complete($ghost, 1)
            ->assertStatus(422)
            ->assertJsonPath('type', 'UPLOAD_SESSION_EXPIRED');

        $this->assertSame(PostStatusEnum::Uploading, $this->reel->refresh()->status);
    }

    public function test_complete_and_abort_refuse_while_another_complete_runs(): void
    {
        $uploadId = $this->initAndSendParts();
        $lock = Cache::lock('reel:multipart:complete:'.$this->reel->id, 60);
        $this->assertTrue($lock->get());

        $this->complete($uploadId)->assertStatus(409)->assertJsonPath('type', 'UPLOAD_IN_PROGRESS');
        $this->abort($uploadId)->assertStatus(409)->assertJsonPath('type', 'UPLOAD_IN_PROGRESS');
        $this->actingAs($this->user, 'api')->postJson($this->url('init'))
            ->assertStatus(409)->assertJsonPath('type', 'UPLOAD_IN_PROGRESS');

        // Parts untouched, so the running complete (here: the retry after release) still works.
        $lock->release();
        $this->complete($uploadId)->assertOk();
    }

    public function test_status_reports_received_parts_then_completion(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 2, str_repeat("\0", 32))->assertOk();

        $this->uploadStatus($uploadId)
            ->assertOk()
            ->assertJsonPath('data.session_valid', true)
            ->assertJsonPath('data.completed', false)
            ->assertJsonPath('data.received_parts', [2])
            ->assertJsonPath('data.status', 'uploading');

        $this->sendPart($uploadId, 1, self::MP4_HEAD)->assertOk();
        $this->complete($uploadId)->assertOk();

        $this->uploadStatus($uploadId)
            ->assertOk()
            ->assertJsonPath('data.session_valid', false)
            ->assertJsonPath('data.completed', true)
            ->assertJsonPath('data.received_parts', [])
            ->assertJsonPath('data.status', 'processing');
    }

    public function test_a_part_still_being_written_does_not_count_as_received(): void
    {
        $uploadId = $this->initAndSendParts();
        file_put_contents($this->tmpDir($uploadId).'/incoming_x', 'half');

        $this->uploadStatus($uploadId)->assertOk()->assertJsonPath('data.received_parts', [1, 2]);
        $this->complete($uploadId, 3)->assertStatus(422);
        $this->complete($uploadId)->assertOk();
    }

    public function test_status_ignores_parts_missing_on_disk(): void
    {
        $uploadId = $this->initAndSendParts();
        @unlink($this->tmpDir($uploadId).'/part_00001');

        $this->uploadStatus($uploadId)->assertOk()->assertJsonPath('data.received_parts', [2]);
    }

    public function test_status_is_owner_only(): void
    {
        $uploadId = $this->init();

        $this->actingAs(User::factory()->create(), 'api')
            ->getJson($this->url('status').'?upload_id='.$uploadId)
            ->assertForbidden();
    }

    public function test_storage_write_is_retried_after_a_transient_failure(): void
    {
        $uploadId = $this->initAndSendParts();

        $name = config('filesystems.media_disk');
        $real = Storage::disk($name);
        $calls = 0;
        $flaky = Mockery::mock($real)->makePartial();
        $flaky->shouldReceive('put')->andReturnUsing(function (...$args) use (&$calls, $real) {
            if (++$calls === 1) {
                throw new RuntimeException('B2 InternalError');
            }

            return $real->put(...$args);
        });
        Storage::set($name, $flaky);

        $this->complete($uploadId)->assertOk()->assertJsonPath('data.status', 'processing');

        $this->assertSame(2, $calls);
        $real->assertExists($this->reel->refresh()->videoRaw('original_path'));
    }

    public function test_reel_is_published_while_the_socket_server_is_down(): void
    {
        $uploadId = $this->initAndSendParts();
        // The real dispatcher, so the live update is really sent — to a port nobody listens on.
        Event::swap(Event::getFacadeRoot()->dispatcher);
        config([
            'broadcasting.default' => 'reverb',
            'broadcasting.connections.reverb' => [
                'driver' => 'reverb',
                'key' => 'key',
                'secret' => 'secret',
                'app_id' => 'app',
                'options' => ['host' => '127.0.0.1', 'port' => 1, 'scheme' => 'http', 'useTLS' => false],
            ],
        ]);
        Exceptions::fake();

        $this->complete($uploadId)->assertOk()->assertJsonPath('data.status', 'processing');

        Exceptions::assertReported(BroadcastException::class);
        $this->assertSame(PostStatusEnum::Processing, $this->reel->refresh()->status);
        Queue::assertPushed(ProcessPostVideoJob::class, 1);
    }

    private function init(): string
    {
        return (string) $this->actingAs($this->user, 'api')
            ->postJson($this->url('init'))
            ->assertOk()
            ->json('data.upload_id');
    }

    private function initAndSendParts(): string
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1, self::MP4_HEAD)->assertOk();
        $this->sendPart($uploadId, 2, str_repeat("\0", 32))->assertOk();

        return $uploadId;
    }

    private function sendPart(string $uploadId, int $number, string $bytes): TestResponse
    {
        return $this->actingAs($this->user, 'api')->post($this->url('part'), [
            'upload_id' => $uploadId,
            'part_number' => $number,
            'file' => UploadedFile::fake()->createWithContent("p{$number}.bin", $bytes),
        ], ['Accept' => 'application/json']);
    }

    private function complete(string $uploadId, int $totalParts = 2): TestResponse
    {
        return $this->actingAs($this->user, 'api')->postJson($this->url('complete'), [
            'upload_id' => $uploadId,
            'total_parts' => $totalParts,
            'filename' => 'VID.mp4',
            'content_type' => 'video/mp4',
        ]);
    }

    private function abort(string $uploadId): TestResponse
    {
        return $this->actingAs($this->user, 'api')->postJson($this->url('abort'), ['upload_id' => $uploadId]);
    }

    private function uploadStatus(string $uploadId): TestResponse
    {
        return $this->actingAs($this->user, 'api')->getJson($this->url('status').'?upload_id='.$uploadId);
    }

    private function url(string $action): string
    {
        return '/api/v1/reels/'.$this->reel->id.'/upload/'.$action;
    }

    private function tmpDir(string $uploadId): string
    {
        return storage_path('app/tmp/reels-multipart/'.$this->reel->id.'/'.$uploadId);
    }
}
