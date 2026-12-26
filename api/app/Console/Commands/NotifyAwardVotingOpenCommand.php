<?php

namespace App\Console\Commands;

use App\Enums\Award\AwardShowStatusEnum;
use App\Models\AwardShow;
use App\Services\Award\AwardPushNotifier;
use Illuminate\Console\Command;
use Throwable;

/**
 * Send the "voting is open" push for shows ops opened ahead of voting_opens_at, once that time arrives.
 */
class NotifyAwardVotingOpenCommand extends Command
{
    protected $signature = 'awards:notify-voting-open';

    protected $description = 'Send the Fan Awards "voting is open" push for shows whose voting window has started';

    public function handle(AwardPushNotifier $notifier): int
    {
        $sent = 0;

        AwardShow::query()
            ->where('status', AwardShowStatusEnum::VOTING_OPEN->value)
            ->whereNull('voting_notified_at')
            ->lazyById()
            ->each(function (AwardShow $show) use ($notifier, &$sent) {
                try {
                    $sent += (int) $notifier->votingOpen($show);
                } catch (Throwable $e) {
                    report($e);
                }
            });

        $this->info("Sent {$sent} voting push(es).");

        return self::SUCCESS;
    }
}
