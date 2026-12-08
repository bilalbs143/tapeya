<?php

namespace App\Enums\Ad;

use App\Enums\BaseEnumTrait;

enum AdSurfaceEnum: string
{
    use BaseEnumTrait;

    case HomeFeed = 'home_feed';
    case ReelsFeed = 'reels_feed';
    case LiveOverlay = 'live_overlay';
    case LiveBreak = 'live_break';
    case HighlightPreroll = 'highlight_preroll';
    case HighlightOverlay = 'highlight_overlay';
    case HighlightMidroll = 'highlight_midroll';
    case EntertainmentPreroll = 'entertainment_preroll';
    case EntertainmentOverlay = 'entertainment_overlay';
    case EntertainmentMidroll = 'entertainment_midroll';

    public function label(): string
    {
        return match ($this) {
            self::HomeFeed => 'Home Feed',
            self::ReelsFeed => 'Reels Feed',
            self::LiveOverlay => 'Live Overlay',
            self::LiveBreak => 'Live Break',
            self::HighlightPreroll => 'Highlight Pre-roll',
            self::HighlightOverlay => 'Highlight Overlay',
            self::HighlightMidroll => 'Highlight Mid-roll',
            self::EntertainmentPreroll => 'Entertainment Pre-roll',
            self::EntertainmentOverlay => 'Entertainment Overlay',
            self::EntertainmentMidroll => 'Entertainment Mid-roll',
        };
    }

    public function family(): AdProductFamilyEnum
    {
        return match ($this) {
            self::HomeFeed, self::ReelsFeed => AdProductFamilyEnum::InFeed,
            self::LiveOverlay,
            self::LiveBreak,
            self::HighlightPreroll,
            self::HighlightOverlay,
            self::HighlightMidroll,
            self::EntertainmentPreroll,
            self::EntertainmentOverlay,
            self::EntertainmentMidroll => AdProductFamilyEnum::Watch,
        };
    }

    public function isFeedSurface(): bool
    {
        return $this->family() === AdProductFamilyEnum::InFeed;
    }

    public function isLiveSurface(): bool
    {
        return $this === self::LiveOverlay || $this === self::LiveBreak;
    }

    public function isVodSurface(): bool
    {
        return $this === self::HighlightPreroll
            || $this === self::HighlightOverlay
            || $this === self::HighlightMidroll
            || $this === self::EntertainmentPreroll
            || $this === self::EntertainmentOverlay
            || $this === self::EntertainmentMidroll;
    }

    /**
     * @return list<string>
     */
    public static function valuesForFamily(AdProductFamilyEnum $family): array
    {
        return array_values(array_map(
            static fn (self $surface): string => $surface->value,
            array_filter(
                self::cases(),
                static fn (self $surface): bool => $surface->family() === $family,
            ),
        ));
    }
}
