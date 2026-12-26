<?php

namespace App\Support\Award;

use DOMDocument;
use DOMElement;
use DOMNode;
use InvalidArgumentException;

/**
 * Cleans an uploaded category icon down to plain shapes. The app only uses it as a mask filled with the
 * category's colour, where scripts never run; this keeps what we store and serve harmless anyway.
 * Anything visible we can't keep is refused rather than dropped, so staff never save a broken icon.
 */
final class AwardIconSvg
{
    public const MAX_BYTES = 20_000;

    private const SVG_NS = 'http://www.w3.org/2000/svg';

    private const SHAPES = ['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon'];

    /** `use` is left out on purpose: nested references can blow up into millions of shapes. */
    private const CONTAINERS = ['svg', 'g', 'defs', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop', 'style'];

    private const IGNORED = ['title', 'desc', 'metadata'];

    private const ATTRIBUTES = '/^(id|class|style|d|points|x|y|x1|x2|y1|y2|cx|cy|fx|fy|r|rx|ry|width|height|viewBox|preserveAspectRatio'
        .'|transform|opacity|display|visibility|color|offset|fill(-[a-z]+)?|stroke(-[a-z]+)?|stop-(color|opacity)|clip-(path|rule)|mask'
        .'|vector-effect|paint-order|(gradient|clipPath|mask|maskContent)Units|gradientTransform|spreadMethod)$/';

    /** Outside links (`//`, or a function that loads one), scripts and CSS escapes (which can hide either). `url(#id)` stays. */
    private const UNSAFE_VALUE = '/\/\/|src\(|image-set\(|url\(\s*["\']?\s*(?!#)|@import|javascript:|expression\(|\\\\|</i';

    /**
     * @throws InvalidArgumentException with a message for staff
     */
    public static function clean(string $svg): string
    {
        if (strlen($svg) > self::MAX_BYTES) {
            throw new InvalidArgumentException('The icon file is too large. Keep it under 20 KB.');
        }
        if (stripos($svg, '<!ENTITY') !== false) {
            throw new InvalidArgumentException('The icon has document entities. Export it as a plain SVG.');
        }

        $root = self::parse($svg);
        if ($root === null) {
            throw new InvalidArgumentException('The file is not a valid SVG.');
        }

        self::walk($root);

        $shapes = 0;
        foreach (self::SHAPES as $shape) {
            $shapes += $root->getElementsByTagNameNS(self::SVG_NS, $shape)->length;
        }
        if ($shapes === 0) {
            throw new InvalidArgumentException('The icon has no shapes in it.');
        }

        // Sized by whoever shows it; the viewBox keeps the proportions.
        if (! $root->hasAttribute('viewBox')) {
            $width = (float) $root->getAttribute('width');
            $height = (float) $root->getAttribute('height');
            if ($width <= 0 || $height <= 0) {
                throw new InvalidArgumentException('The icon has no size. Export it with a viewBox.');
            }
            $root->setAttribute('viewBox', "0 0 $width $height");
        }
        $root->removeAttribute('width');
        $root->removeAttribute('height');

        $clean = (string) $root->ownerDocument->saveXML($root);
        // Whatever leaned on the document header we drop (an entity the check above missed) won't draw any more.
        if (self::parse($clean) === null) {
            throw new InvalidArgumentException('The file is not a valid SVG.');
        }

        return $clean;
    }

    private static function parse(string $svg): ?DOMElement
    {
        // Icons copied out of a web page have no namespace, and don't draw as an image without one.
        if (! str_contains($svg, self::SVG_NS)) {
            $svg = (string) preg_replace('/<svg(?=[\s>])/', '<svg xmlns="'.self::SVG_NS.'"', $svg, 1);
        }

        $document = new DOMDocument;
        $previous = libxml_use_internal_errors(true);
        $loaded = trim($svg) !== '' && $document->loadXML(trim($svg), LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $root = $loaded ? $document->documentElement : null;

        return $root?->localName === 'svg' && $root->namespaceURI === self::SVG_NS ? $root : null;
    }

    private static function walk(DOMElement $element): void
    {
        foreach (iterator_to_array($element->attributes) as $attribute) {
            if ($attribute->prefix !== '' || ! preg_match(self::ATTRIBUTES, $attribute->name) || preg_match(self::UNSAFE_VALUE, $attribute->value)) {
                $element->removeAttributeNode($attribute);
            }
        }

        foreach (iterator_to_array($element->childNodes) as $child) {
            if (! self::keep($child, $element)) {
                $element->removeChild($child);
            } elseif ($child instanceof DOMElement) {
                self::walk($child);
            }
        }
    }

    private static function keep(DOMNode $node, DOMElement $parent): bool
    {
        if (! $node instanceof DOMElement) {
            // Text only means something inside <style>.
            return $parent->localName === 'style' && in_array($node->nodeType, [XML_TEXT_NODE, XML_CDATA_SECTION_NODE], true);
        }
        // Editor leftovers (Inkscape, Illustrator).
        if ($node->namespaceURI !== self::SVG_NS || in_array($node->localName, self::IGNORED, true)) {
            return false;
        }
        if (! in_array($node->localName, [...self::SHAPES, ...self::CONTAINERS], true)) {
            throw new InvalidArgumentException("The icon uses <{$node->localName}>, which isn't supported. Export it as plain shapes.");
        }
        if ($node->localName === 'style' && preg_match(self::UNSAFE_VALUE, $node->textContent)) {
            throw new InvalidArgumentException('The icon loads styles from outside. Export it as plain shapes.');
        }

        return true;
    }
}
