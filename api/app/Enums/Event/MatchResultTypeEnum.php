<?php

namespace App\Enums\Event;

use App\Enums\BaseEnumTrait;

/**
 * How a completed match was decided. Set on completion; null while the match is unfinished.
 * Replaces inferring "completed + no winner = Tie", which also mislabelled declared draws.
 */
enum MatchResultTypeEnum: string
{
    use BaseEnumTrait;

    case NORMAL = 'normal';         // won by runs / wickets
    case TIE = 'tie';               // scores level, no Super Over (or it was abandoned / tied and finished)
    case SUPER_OVER = 'super_over'; // scores level, decided by a Super Over
    case DECLARED = 'declared';     // winner awarded by the organizer / referee
    case DRAW = 'draw';             // declared without a winner
    case NO_RESULT = 'no_result';

    public function label(): string
    {
        return match ($this) {
            self::NORMAL => 'Result',
            self::TIE => 'Match Tied',
            self::SUPER_OVER => 'Won via Super Over',
            self::DECLARED => 'Match Awarded',
            self::DRAW => 'Match Drawn',
            self::NO_RESULT => 'No Result',
        };
    }
}
