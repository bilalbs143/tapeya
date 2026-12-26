<?php

namespace App\Services\Award;

use App\Enums\Push\NotificationEventEnum;
use App\Models\AwardShow;
use App\Models\PushNotificationTemplate;
use App\Services\Push\PushNotificationService;
use Throwable;

/**
 * Fan Awards pushes to everyone. Ops switch either push off by deactivating its template in Push
 * Templates. Failures are thrown, so the caller (queue job or scheduled command) can try again.
 */
final class AwardPushNotifier
{
    public function __construct(private readonly PushNotificationService $pushService) {}

    /**
     * "Voting is open", once per show, when its window actually starts. Called when ops open voting
     * and every minute by `awards:notify-voting-open`, which covers shows opened ahead of time.
     */
    public function votingOpen(AwardShow $show): bool
    {
        if (! $show->isVotingWindowOpen()) {
            return false;
        }

        // Claim it first: the listener and the command may run at the same moment.
        $claim = AwardShow::query()->whereKey($show->id);
        if ((clone $claim)->whereNull('voting_notified_at')->update(['voting_notified_at' => now()]) === 0) {
            return false;
        }

        try {
            return $this->send($show, NotificationEventEnum::AWARD_VOTING_OPEN);
        } catch (Throwable $e) {
            $claim->update(['voting_notified_at' => null]);

            throw $e;
        }
    }

    public function resultsAnnounced(AwardShow $show): bool
    {
        return $this->send($show, NotificationEventEnum::AWARD_RESULTS_ANNOUNCED);
    }

    private function send(AwardShow $show, NotificationEventEnum $event): bool
    {
        $active = PushNotificationTemplate::query()
            ->where('key', $event->value)
            ->where('is_active', true)
            ->exists();
        if (! $active) {
            return false;
        }

        $this->pushService->dispatch($event, [
            'show_name' => $show->name,
            'show_slug' => $show->slug,
            'deep_link' => '/awards/'.$show->slug,
        ]);

        return true;
    }
}
