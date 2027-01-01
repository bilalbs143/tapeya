<?php

namespace Tests\Feature\Post;

use App\Enums\Post\PostStatusEnum;
use App\Models\Post;
use App\Models\User;
use Aws\CommandInterface;
use Aws\Exception\AwsException;
use Aws\Result;
use Aws\S3\Exception\S3Exception;
use Database\Seeders\SystemSettingsSeeder;
use GuzzleHttp\Promise\Create;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesVideoPosts;
use Tests\TestCase;

/** Reel parts go on to storage while the phone is still sending, and a storage problem never costs the reel. */
class ReelPartForwardingTest extends TestCase
{
    use CreatesVideoPosts;
    use RefreshDatabase;

    private User $user;

    private Post $reel;

    /** @var array<string, string> stored key => bytes */
    private array $objects = [];

    /** @var array<string, array<int, string>> open upload => part number => bytes */
    private array $uploads = [];

    /** @var list<string> */
    private array $calls = [];

    /** @var array<string, int> operation => how many more times it fails */
    private array $failures = [];

    private bool $loseJoinAnswer = false;

    /** @var (callable(): void)|null */
    private $onPartSent = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        Queue::fake();
        Event::fake();

        config(['filesystems.media_disk' => 's3']);
        Storage::set('s3', Storage::build([
            'driver' => 's3', 'key' => 'k', 'secret' => 's', 'region' => 'eu', 'bucket' => 'b', 'throw' => true,
            'retries' => 0,
            'handler' => fn (CommandInterface $command): PromiseInterface => $this->storage($command),
        ]));

        $this->user = User::factory()->create();
        $this->reel = $this->makeVideoPost($this->user, [
            'status' => PostStatusEnum::Uploading,
            'published_at' => null,
        ]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory(storage_path('app/tmp/reels-multipart/'.$this->reel->id));
        parent::tearDown();
    }

    public function test_parts_are_on_storage_before_complete_and_only_joined_there(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->assertSame(['CreateMultipartUpload', 'UploadPart'], $this->calls);
        $this->sendPart($uploadId, 2)->assertOk();

        $this->calls = [];
        $this->complete($uploadId, 2)->assertOk()->assertJsonPath('data.status', 'processing');

        $this->assertNotContains('UploadPart', $this->calls);
        $this->assertNotContains('PutObject', $this->calls);
        $this->assertStored(2);
    }

    public function test_parts_that_overtake_the_first_one_are_sent_with_it_in_the_right_order(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 3)->assertOk();
        $this->sendPart($uploadId, 2)->assertOk();
        $this->assertSame([], $this->calls);
        $this->sendPart($uploadId, 1)->assertOk();

        $this->complete($uploadId, 3)->assertOk();

        $this->assertStored(3);
    }

    public function test_a_part_that_could_not_be_sent_ahead_is_sent_by_complete(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->failures = ['UploadPart' => 1];
        $this->sendPart($uploadId, 2)->assertOk();

        $this->complete($uploadId, 2)->assertOk();

        $this->assertNotContains('PutObject', $this->calls);
        $this->assertStored(2);
    }

    public function test_a_part_sent_again_with_other_bytes_replaces_the_one_on_storage(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->sendPart($uploadId, 2, 'cut off')->assertOk();
        $this->sendPart($uploadId, 2)->assertOk();

        $this->complete($uploadId, 2)->assertOk();

        $this->assertStored(2);
    }

    public function test_the_whole_video_is_stored_when_storage_cannot_join_the_parts(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->sendPart($uploadId, 2)->assertOk();
        $this->failures = ['CompleteMultipartUpload' => 9];
        $this->calls = [];

        $this->complete($uploadId, 2)->assertOk()->assertJsonPath('data.status', 'processing');

        $this->assertStored(2);
        $this->assertContains('AbortMultipartUpload', $this->calls);
    }

    public function test_a_lost_answer_from_storage_does_not_store_the_video_twice(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->sendPart($uploadId, 2)->assertOk();
        $this->loseJoinAnswer = true;

        $this->complete($uploadId, 2)->assertOk();

        $this->assertNotContains('PutObject', $this->calls);
        $this->assertStored(2);
    }

    public function test_a_slow_complete_keeps_its_lock(): void
    {
        $uploadId = $this->init();
        $this->failures = ['UploadPart' => 3];
        foreach ([1, 2, 3] as $number) {
            $this->sendPart($uploadId, $number)->assertOk();
        }
        $lockWasFree = [];
        $this->onPartSent = function () use (&$lockWasFree) {
            $this->travel(10)->minutes();
            $lockWasFree[] = Cache::lock('reel:multipart:complete:'.$this->reel->id, 1)->get();
        };

        $this->complete($uploadId, 3)->assertOk();

        $this->assertSame([false, false, false], $lockWasFree);
        $this->assertStored(3);
    }

    public function test_a_new_upload_cancels_the_one_it_replaces(): void
    {
        $old = $this->init();
        $this->sendPart($old, 1)->assertOk();
        $this->assertCount(1, $this->uploads);

        $new = $this->init();

        $this->assertSame([], $this->uploads);
        $this->assertDirectoryDoesNotExist(storage_path("app/tmp/reels-multipart/{$this->reel->id}/{$old}"));
        $this->sendPart($new, 1)->assertOk();
        $this->complete($new, 1)->assertOk();
        $this->assertStored(1);
    }

    public function test_a_video_of_one_short_part_is_not_sent_ahead(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1, substr($this->bytes(1), 0, 1000))->assertOk();
        $this->assertSame([], $this->calls);

        $this->complete($uploadId, 1)->assertOk();

        $this->assertSame([substr($this->bytes(1), 0, 1000)], array_values($this->objects));
    }

    public function test_abort_and_the_purge_cancel_the_upload_on_storage(): void
    {
        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->assertCount(1, $this->uploads);
        $this->actingAs($this->user, 'api')->postJson($this->url('abort'), ['upload_id' => $uploadId])->assertOk();
        $this->assertSame([], $this->uploads);

        $uploadId = $this->init();
        $this->sendPart($uploadId, 1)->assertOk();
        $this->assertCount(1, $this->uploads);
        touch(storage_path("app/tmp/reels-multipart/{$this->reel->id}/{$uploadId}"), now()->subHours(30)->getTimestamp());
        $this->artisan('posts:purge-stale-uploads')->assertSuccessful();
        $this->assertSame([], $this->uploads);
    }

    private function assertStored(int $parts): void
    {
        $key = $this->reel->refresh()->videoRaw('original_path');
        $this->assertStringEndsWith('.mp4', $key);
        // Not assertSame: a failure would print megabytes.
        $this->assertTrue($this->objects[$key] === implode('', array_map($this->bytes(...), range(1, $parts))));
        $this->assertCount(1, $this->objects);
        $this->assertSame([], $this->uploads);
    }

    /** As the app cuts them: full parts, then a short last one. */
    private function bytes(int $number): string
    {
        $head = $number === 1 ? "\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2" : '';

        return str_pad($head, 5 * 1024 * 1024, (string) $number);
    }

    private function storage(CommandInterface $command): PromiseInterface
    {
        $name = $command->getName();
        $this->calls[] = $name;
        if (($this->failures[$name] ?? 0) > 0) {
            $this->failures[$name]--;

            return Create::rejectionFor(new AwsException('InternalError', $command));
        }

        $id = $command['UploadId'] ?? null;
        $key = $command['Key'] ?? '';
        $body = match (true) {
            isset($command['SourceFile']) => file_get_contents($command['SourceFile']),
            isset($command['Body']) => (string) $command['Body'],
            default => '',
        };

        switch ($name) {
            case 'CreateMultipartUpload':
                $this->assertSame('video/mp4', $command['ContentType']);
                $this->assertNull($command['ACL'] ?? null);
                $id = 'u'.count($this->calls);
                $this->uploads[$id] = [];

                return Create::promiseFor(new Result(['UploadId' => $id]));
            case 'UploadPart':
                $this->uploads[$id][$command['PartNumber']] = $body;
                if ($this->onPartSent) {
                    ($this->onPartSent)();
                }

                return Create::promiseFor(new Result(['ETag' => '"'.md5($body).'"']));
            case 'CompleteMultipartUpload':
                $this->objects[$key] = '';
                foreach ($command['MultipartUpload']['Parts'] as $part) {
                    $bytes = $this->uploads[$id][$part['PartNumber']];
                    $this->assertSame('"'.md5($bytes).'"', $part['ETag']);
                    $this->objects[$key] .= $bytes;
                }
                unset($this->uploads[$id]);
                if ($this->loseJoinAnswer) {
                    return Create::rejectionFor(new AwsException('Timed out', $command));
                }
                break;
            case 'AbortMultipartUpload':
                unset($this->uploads[$id]);
                break;
            case 'PutObject':
                $this->objects[$key] = $body;
                break;
            case 'HeadObject':
                if (! isset($this->objects[$key])) {
                    return Create::rejectionFor(new S3Exception('Not found', $command, ['code' => 'NotFound', 'response' => new Response(404)]));
                }

                return Create::promiseFor(new Result(['ContentLength' => strlen($this->objects[$key])]));
        }

        return Create::promiseFor(new Result);
    }

    private function init(): string
    {
        return (string) $this->actingAs($this->user, 'api')
            ->postJson($this->url('init'))->assertOk()->json('data.upload_id');
    }

    private function sendPart(string $uploadId, int $number, ?string $bytes = null): TestResponse
    {
        return $this->actingAs($this->user, 'api')->post($this->url('part'), [
            'upload_id' => $uploadId,
            'part_number' => $number,
            'file' => UploadedFile::fake()->createWithContent("p{$number}.bin", $bytes ?? $this->bytes($number)),
        ], ['Accept' => 'application/json']);
    }

    private function complete(string $uploadId, int $totalParts): TestResponse
    {
        return $this->actingAs($this->user, 'api')->postJson($this->url('complete'), [
            'upload_id' => $uploadId,
            'total_parts' => $totalParts,
            'filename' => 'VID.mp4',
        ]);
    }

    private function url(string $action): string
    {
        return "/api/v1/reels/{$this->reel->id}/upload/{$action}";
    }
}
