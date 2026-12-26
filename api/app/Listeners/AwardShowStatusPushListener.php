<?php

namespace App\Listeners;

use App\Enums\Award\AwardShowStatusEnum;
use App\Events\Award\AwardShowStatusChanged;
use App\Services\Award\AwardPushNotifier;
use Illuminate\Contracts\Queue\ShouldQueue;

/**
 * Fan Awards push (design §10 phase 6): when voting opens and when results are announced.
 * Ceremony shows skip the results push (winners are revealed live instead). A failure fails
 * the job, so the queue retries it.
 */
class AwardShowStatusPushListener implements ShouldQueue
{
    public string $queue = 'push-notifications';

    /** @var list<int> seconds between tries */
    public array $backoff = [10, 60];

    public function __construct(private readonly AwardPushNotifier $notifier) {}

    public function handle(AwardShowStatusChanged $event): void
    {
        $show = $event->show;

        if ($event->to === AwardShowStatusEnum::VOTING_OPEN) {
            $this->notifier->votingOpen($show);
        } elseif ($event->to === AwardShowStatusEnum::ANNOUNCED && ! $show->ceremony_enabled) {
            $this->notifier->resultsAnnounced($show);
        }
    }
}
