<?php

namespace Tests\Feature\Push;

use App\Enums\Push\PushNotificationStatusEnum;
use App\Enums\Push\PushTargetTypeEnum;
use App\Enums\Push\PushTriggeredByEnum;
use App\Jobs\SendPushNotificationJob;
use App\Models\DeviceToken;
use App\Models\PushNotificationLog;
use App\Models\User;
use App\Services\Push\PushSender;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class SendPushNotificationJobTest extends TestCase
{
    use RefreshDatabase;

    /** @var list<string> */
    private array $sent = [];

    private function log(int $devices): PushNotificationLog
    {
        $user = User::factory()->create();
        for ($i = 1; $i <= $devices; $i++) {
            DeviceToken::query()->create(['user_id' => $user->id, 'token' => 'tok-'.$i, 'platform' => 'android', 'is_active' => true]);
        }

        return PushNotificationLog::query()->create([
            'title' => 'Hi',
            'body' => 'Body',
            'data' => [],
            'target_type' => PushTargetTypeEnum::ALL,
            'triggered_by' => PushTriggeredByEnum::SYSTEM,
            'status' => PushNotificationStatusEnum::QUEUED,
        ]);
    }

    /** @param  ?callable(int): void  $onBatch */
    private function sender(?callable $onBatch = null): PushSender
    {
        $batch = 0;
        $sender = Mockery::mock(PushSender::class);
        $sender->shouldReceive('sendToTokens')->andReturnUsing(function (array $tokens) use (&$batch, $onBatch): array {
            $onBatch && $onBatch(++$batch);
            $this->sent = [...$this->sent, ...$tokens];
            // Like the FCM driver, switch off dead tokens part-way through the send.
            DeviceToken::query()->where('token', $tokens[0])->update(['is_active' => false]);

            return ['success_count' => count($tokens), 'failure_count' => 0, 'invalid_tokens' => []];
        });

        return $sender;
    }

    public function test_every_device_gets_it_once_even_when_dead_tokens_are_switched_off_on_the_way(): void
    {
        $log = $this->log(230);

        (new SendPushNotificationJob($log->id))->handle($this->sender());

        $this->assertCount(230, $this->sent);
        $this->assertCount(230, array_unique($this->sent));
        $this->assertSame(PushNotificationStatusEnum::SENT, $log->fresh()->status);
        $this->assertSame(230, $log->fresh()->total_tokens);
    }

    public function test_a_retry_carries_on_without_notifying_the_same_devices_again(): void
    {
        $log = $this->log(230);

        try {
            (new SendPushNotificationJob($log->id))->handle($this->sender(function (int $batch): void {
                if ($batch === 2) {
                    throw new RuntimeException('network gone');
                }
            }));
            $this->fail('The first run should have failed.');
        } catch (RuntimeException) {
            $this->assertSame(PushNotificationStatusEnum::FAILED, $log->fresh()->status);
        }

        (new SendPushNotificationJob($log->id))->handle($this->sender());

        $this->assertCount(230, $this->sent);
        $this->assertCount(230, array_unique($this->sent));
        $this->assertSame(PushNotificationStatusEnum::SENT, $log->fresh()->status);
        $this->assertSame(230, $log->fresh()->success_count);
    }

    public function test_a_long_send_hands_the_rest_to_a_new_job_before_the_timeout(): void
    {
        Queue::fake();
        $log = $this->log(230);
        $slow = $this->sender(fn () => $this->travel(50)->seconds());

        (new SendPushNotificationJob($log->id))->handle($slow);

        $this->assertCount(100, $this->sent);
        $this->assertSame(PushNotificationStatusEnum::PROCESSING, $log->fresh()->status);
        Queue::assertPushedOn('push-notifications', SendPushNotificationJob::class);

        (new SendPushNotificationJob($log->id))->handle($slow);
        (new SendPushNotificationJob($log->id))->handle($slow);

        $this->assertCount(230, array_unique($this->sent));
        $this->assertCount(230, $this->sent);
        $this->assertSame(PushNotificationStatusEnum::SENT, $log->fresh()->status);
    }

    public function test_a_job_killed_by_its_timeout_does_not_leave_the_log_processing(): void
    {
        $log = $this->log(1);
        $log->update(['status' => PushNotificationStatusEnum::PROCESSING]);

        (new SendPushNotificationJob($log->id))->failed(new RuntimeException('timed out'));

        $this->assertSame(PushNotificationStatusEnum::FAILED, $log->fresh()->status);
    }
}
