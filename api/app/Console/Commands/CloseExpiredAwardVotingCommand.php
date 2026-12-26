<?php

namespace App\Console\Commands;

use App\Enums\Award\AwardShowStatusEnum;
use App\Models\AwardShow;
use App\Services\Award\AwardShowStateMachine;
use Illuminate\Console\Command;
use Throwable;

/**
 * Move shows past voting_closes_at from voting_open to voting_closed.
 * The vote endpoint already rejects late votes; this keeps the status honest.
 */
class CloseExpiredAwardVotingCommand extends Command
{
    protected $signature = 'awards:close-expired';

    protected $description = 'Close Fan Awards voting for shows past voting_closes_at';

    public function handle(AwardShowStateMachine $machine): int
    {
        $closed = 0;

        AwardShow::query()
            ->where('status', AwardShowStatusEnum::VOTING_OPEN->value)
            ->whereNotNull('voting_closes_at')
            ->where('voting_closes_at', '<=', now())
            ->lazyById()
            ->each(function (AwardShow $show) use ($machine, &$closed) {
                try {
                    $machine->transition($show, AwardShowStatusEnum::VOTING_CLOSED);
                    $closed++;
                } catch (Throwable $e) {
                    report($e);
                }
            });

        $this->info("Closed voting on {$closed} show(s).");

        return self::SUCCESS;
    }
}
