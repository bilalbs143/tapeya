<?php

namespace App\Enums\Ad;

use App\Enums\BaseEnumTrait;

enum AdProductFamilyEnum: string
{
    use BaseEnumTrait;

    case InFeed = 'in_feed';
    case Watch = 'watch';

    public function label(): string
    {
        return match ($this) {
            self::InFeed => 'In-Feed',
            self::Watch => 'Watch: Live, Highlights, Entertainment',
        };
    }
}
