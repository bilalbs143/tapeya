<?php

namespace App\Enums\Award;

use App\Enums\BaseEnumTrait;

/**
 * Icon staff picked for a category. No value means the app picks one from the title. The drawings live
 * in the app (`CategoryGlyph.tsx`) and the backoffice (`award-icons.ts`); an app that doesn't know a
 * newer value falls back to its own pick.
 */
enum AwardCategoryIconEnum: string
{
    use BaseEnumTrait;

    case BAT = 'bat';
    case BALL = 'ball';
    case STUMPS = 'stumps';
    case GLOVE = 'glove';
    case ALL_ROUND = 'all_round';
    case CAP = 'cap';
    case SIX = 'six';
    case TROPHY = 'trophy';
    case STAR = 'star';
    case MEDAL = 'medal';
    case CROWN = 'crown';
    case BOLT = 'bolt';
    /** Uploaded by staff; the drawing is in `icon_svg`. */
    case CUSTOM = 'custom';

    public function label(): string
    {
        return match ($this) {
            self::ALL_ROUND => 'Bat and Ball',
            default => ucfirst($this->value),
        };
    }
}
