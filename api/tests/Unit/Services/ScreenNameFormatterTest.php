<?php

namespace Tests\Unit\Services;

use App\Services\Analytics\ScreenNameFormatter;
use PHPUnit\Framework\TestCase;

class ScreenNameFormatterTest extends TestCase
{
    public function test_known_routes_get_friendly_labels(): void
    {
        $this->assertSame('Home', ScreenNameFormatter::describe('/')['label']);
        $this->assertSame('Watching a Live Broadcast', ScreenNameFormatter::describe('/live/broadcast/65')['label']);
        $this->assertSame('/live/broadcast/:id', ScreenNameFormatter::describe('/live/broadcast/65?ref=push')['path']);
    }

    public function test_placeholders_are_ignored(): void
    {
        $this->assertNull(ScreenNameFormatter::describe('(not set)'));
        $this->assertNull(ScreenNameFormatter::describe(''));
        $this->assertNull(ScreenNameFormatter::describe('(other)'));
    }

    public function test_unknown_paths_fall_back_to_title_cased_segments(): void
    {
        $this->assertSame('Shop › Order History', ScreenNameFormatter::describe('/shop/order-history/')['label']);
        $this->assertSame('Fixtures', ScreenNameFormatter::describe('/fixtures/12')['label']);
        $this->assertSame('Tapeya', ScreenNameFormatter::describe('Tapeya')['label']);
    }

    public function test_roll_up_merges_ids_and_sorts_by_count(): void
    {
        $rows = ScreenNameFormatter::rollUp([
            '/live/broadcast/65' => 50,
            '/live/broadcast/62' => 30,
            '/' => 60,
            '(not set)' => 999,
            '/you' => 10,
        ], 2);

        $this->assertSame([
            ['label' => 'Watching a Live Broadcast', 'path' => '/live/broadcast/:id', 'count' => 80],
            ['label' => 'Home', 'path' => '/', 'count' => 60],
        ], $rows);
    }
}
