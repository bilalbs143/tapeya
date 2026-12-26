<?php

namespace App\Enums\Award;

use App\Enums\BaseEnumTrait;

enum AwardDecisionModeEnum: string
{
    use BaseEnumTrait;

    case FAN_VOTE = 'fan_vote';
    case CURATED = 'curated';

    public function label(): string
    {
        return match ($this) {
            self::FAN_VOTE => 'Fan Vote',
            self::CURATED => 'Panel Pick',
        };
    }
}
