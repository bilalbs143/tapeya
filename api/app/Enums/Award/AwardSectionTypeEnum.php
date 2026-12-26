<?php

namespace App\Enums\Award;

use App\Enums\BaseEnumTrait;

/**
 * Layout section types the app knows how to render (design §5). Adding a case here
 * needs an app release; old apps skip types they do not know.
 */
enum AwardSectionTypeEnum: string
{
    use BaseEnumTrait;

    case HERO = 'hero';
    case TIMELINE = 'timeline';
    case CATEGORIES = 'categories';
    case SPONSORS = 'sponsors';
    case RICH_TEXT = 'rich_text';

    public function label(): string
    {
        return match ($this) {
            self::HERO => 'Hero',
            self::TIMELINE => 'Timeline',
            self::CATEGORIES => 'Categories',
            self::SPONSORS => 'Sponsors',
            self::RICH_TEXT => 'Rich Text',
        };
    }

    /**
     * Default layout for a new show.
     *
     * @return list<array{id: string, type: string, props: array<string, mixed>}>
     */
    public static function defaultSections(): array
    {
        return [
            ['id' => 'hero', 'type' => self::HERO->value, 'props' => []],
            ['id' => 'timeline', 'type' => self::TIMELINE->value, 'props' => []],
            ['id' => 'categories', 'type' => self::CATEGORIES->value, 'props' => []],
            ['id' => 'sponsors', 'type' => self::SPONSORS->value, 'props' => []],
        ];
    }
}
