<?php

namespace App\Jobs;

use App\Enums\Push\PushNotificationStatusEnum;
use App\Enums\Push\PushTargetTypeEnum;
use App\Models\DeviceToken;
use App\Models\PushNotificationLog;
use App\Services\Push\PushSender;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class SendPushNotificationJob implements ShouldQueue
{
    use Queueable;

    /** One FCM request pool, so a killed job repeats at most this many devices. */
    private const BATCH_SIZE = 100;

    private const MAX_SECONDS_PER_JOB = 45;

    public int $tries = 3;

    /** @var list<int> */
    public array $backoff = [60, 120, 300];

    public int $timeout = 120;

    public function __construct(
        public int $logId
    ) {
        $this->onQueue('push-notifications');
    }

    public function handle(PushSender $pushSender): void
    {
        $log = PushNotificationLog::query()->find($this->logId);

        if (! $log || in_array($log->status, [PushNotificationStatusEnum::SENT, PushNotificationStatusEnum::PARTIAL], true)) {
            return;
        }

        $log->update(['status' => PushNotificationStatusEnum::PROCESSING]);

        // Saved after every batch, so a retry carries on instead of notifying the same devices again.
        $progress = Cache::get($this->progressKey(), ['last_id' => 0, 'total' => 0, 'success' => 0, 'failure' => 0]);
        $startedAt = now();

        try {
            while (true) {
                $tokens = DeviceToken::query()
                    ->where('is_active', true)
                    ->when(
                        $log->target_type === PushTargetTypeEnum::USER,
                        fn ($query) => $query->where('user_id', $log->target_user_id),
                    )
                    ->where('id', '>', $progress['last_id'])
                    ->orderBy('id')
                    ->limit(self::BATCH_SIZE)
                    ->pluck('token', 'id');

                if ($tokens->isEmpty()) {
                    break;
                }

                $result = $pushSender->sendToTokens(
                    $tokens->values()->all(),
                    $log->title,
                    $log->body,
                    $log->data ?? [],
                    $log->image_url,
                );

                $progress = [
                    'last_id' => (int) $tokens->keys()->last(),
                    'total' => $progress['total'] + $tokens->count(),
                    'success' => $progress['success'] + $result['success_count'],
                    'failure' => $progress['failure'] + $result['failure_count'],
                ];
                Cache::put($this->progressKey(), $progress, now()->addDay());

                if ($tokens->count() < self::BATCH_SIZE) {
                    break;
                }

                // A send to everyone outlasts one job: hand the rest to a new one well before the timeout.
                if ($startedAt->diffInSeconds(now()) >= self::MAX_SECONDS_PER_JOB) {
                    $log->update($this->counts($progress));
                    self::dispatch($this->logId);

                    return;
                }
            }

            $log->update([
                ...$this->counts($progress),
                'status' => match (true) {
                    $progress['success'] === 0 => PushNotificationStatusEnum::FAILED,
                    $progress['failure'] === 0 => PushNotificationStatusEnum::SENT,
                    default => PushNotificationStatusEnum::PARTIAL,
                },
                'sent_at' => $progress['success'] > 0 ? now() : null,
                'error_message' => $progress['total'] === 0 ? 'No active device tokens found' : null,
            ]);
            Cache::forget($this->progressKey());
        } catch (\Throwable $e) {
            Log::error('SendPushNotificationJob failed', [
                'log_id' => $this->logId,
                'message' => $e->getMessage(),
            ]);

            $log->update([
                ...$this->counts($progress),
                'status' => PushNotificationStatusEnum::FAILED,
                'error_message' => $e->getMessage(),
            ]);

            throw $e;
        }
    }

    /** Also covers a job killed by its timeout, which never reaches the catch above. */
    public function failed(?\Throwable $exception): void
    {
        PushNotificationLog::query()
            ->whereKey($this->logId)
            ->where('status', PushNotificationStatusEnum::PROCESSING)
            ->update([
                'status' => PushNotificationStatusEnum::FAILED,
                'error_message' => $exception?->getMessage() ?? 'Push sending failed after retries.',
            ]);
    }

    private function progressKey(): string
    {
        return 'push-notification-progress:'.$this->logId;
    }

    /**
     * @param  array{last_id: int, total: int, success: int, failure: int}  $progress
     * @return array<string, int>
     */
    private function counts(array $progress): array
    {
        return [
            'total_tokens' => $progress['total'],
            'success_count' => $progress['success'],
            'failure_count' => $progress['failure'],
        ];
    }
}
