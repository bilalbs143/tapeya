<?php

namespace Tests\Unit\Support\Award;

use App\Support\Award\AwardIconSvg;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class AwardIconSvgTest extends TestCase
{
    private const PATH = '<path d="M1 1h9v9z"/>';

    private function svg(string $inside = self::PATH, string $attributes = 'viewBox="0 0 24 24"'): string
    {
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" $attributes>$inside</svg>";
    }

    public function test_keeps_shapes_and_the_styling_that_decides_what_is_filled(): void
    {
        $clean = AwardIconSvg::clean($this->svg(
            '<defs><style>.a{fill:none;stroke:#000}</style><clipPath id="c"><rect width="24" height="24"/></clipPath></defs>'
            .'<g clip-path="url(#c)"><path class="a" d="M1 1h9" style="stroke-width:2" stroke-linecap="round"/></g>'
        ));

        foreach (['.a{fill:none;stroke:#000}', 'clip-path="url(#c)"', 'class="a"', 'stroke-width:2', 'stroke-linecap="round"'] as $kept) {
            $this->assertStringContainsString($kept, $clean);
        }
        $this->assertSame($clean, AwardIconSvg::clean($clean), 'Saving again changes nothing.');
    }

    public function test_drops_editor_leftovers_handlers_and_outside_links(): void
    {
        $clean = AwardIconSvg::clean(
            '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
            .'<!-- made by hand --><svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://inkscape.org/ns" viewBox="0 0 9 9" onload="alert(1)">'
            .'<title>Bat</title><inkscape:grid/><path d="M1 1h9" onclick="alert(2)" inkscape:label="x" fill="url(https://evil.test/a)" style="mask:url(//evil.test/b)"/><path d="M2 2h9" style="mask:src(\'https://evil.test/c\')"/></svg>'
        );

        foreach (['alert', 'evil', 'inkscape:label', 'inkscape:grid', '<title', 'made by hand', 'DOCTYPE'] as $gone) {
            $this->assertStringNotContainsString($gone, $clean);
        }
        $this->assertStringContainsString('d="M1 1h9"', $clean);
    }

    public function test_makes_it_scale_and_draw_on_its_own(): void
    {
        $clean = AwardIconSvg::clean('<svg width="32px" height="16">'.self::PATH.'</svg>');

        $this->assertStringContainsString('xmlns="http://www.w3.org/2000/svg"', $clean);
        $this->assertStringContainsString('viewBox="0 0 32 16"', $clean);
        $this->assertDoesNotMatchRegularExpression('/ (width|height)=/', $clean);
    }

    /** @return array<string, array{string, string}> */
    public static function refused(): array
    {
        $svg = fn (string $inside) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">'.$inside.'</svg>';

        return [
            'empty' => ['', 'not a valid SVG'],
            'not svg' => ['<html><body/></html>', 'not a valid SVG'],
            'broken' => ['<svg><path', 'not a valid SVG'],
            'no shapes' => [$svg('<g/>'), 'no shapes'],
            'no size' => ['<svg xmlns="http://www.w3.org/2000/svg">'.self::PATH.'</svg>', 'no size'],
            'script' => [$svg(self::PATH.'<script>alert(1)</script>'), '<script>'],
            'photo inside' => [$svg(self::PATH.'<image href="data:image/png;base64,AA"/>'), '<image>'],
            'text' => [$svg(self::PATH.'<text>MVP</text>'), '<text>'],
            'html inside' => [$svg(self::PATH.'<foreignObject/>'), '<foreignObject>'],
            'nested copies' => [$svg('<defs>'.self::PATH.'</defs><use href="#a"/>'), '<use>'],
            'outside css' => [$svg('<style>@import "//evil.test/a.css";</style>'.self::PATH), 'styles from outside'],
            'css image-set' => [$svg('<style>path{mask:image-set("https://evil.test/a" 1x)}</style>'.self::PATH), 'styles from outside'],
            'css src' => [$svg('<style>path{mask:src("a.svg")}</style>'.self::PATH), 'styles from outside'],
            'entities hidden by an encoding' => [
                '<?xml version="1.0" encoding="UTF-7"?>+ADwAIQ-DOCTYPE svg [+ADwAIQ-ENTITY a "b">]>'.$svg('<path id="&a;" d="M1 1h9"/>'),
                'not a valid SVG',
            ],
            'entities' => ['<!DOCTYPE svg [<!ENTITY a "b">]>'.$svg(self::PATH), 'entities'],
            'too big' => [$svg('<path d="'.str_repeat('M1 1', 6000).'"/>'), 'too large'],
        ];
    }

    #[DataProvider('refused')]
    public function test_refuses_what_it_cannot_keep(string $svg, string $reason): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage($reason);
        AwardIconSvg::clean($svg);
    }
}
