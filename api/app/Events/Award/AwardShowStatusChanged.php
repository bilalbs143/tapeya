<?php

namespace App\Events\Award;

use App\Enums\Award\AwardShowStatusEnum;
use App\Models\AwardShow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Fired after a show's status transition is committed (push notifications listen here).
 */
class AwardShowStatusChanged
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public readonly AwardShow $show,
        public readonly AwardShowStatusEnum $from,
        public readonly AwardShowStatusEnum $to,
    ) {}
}
