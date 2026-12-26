import type { ComponentType } from 'react';

import { CategoriesSection } from './CategoriesSection';
import { HeroSection } from './HeroSection';
import { RichTextSection } from './RichTextSection';
import { SponsorsSection } from './SponsorsSection';
import { TimelineSection } from './TimelineSection';
import type { AwardSectionProps } from './types';

/**
 * Section type → component (design §5). A type not listed here is skipped silently, so ops can
 * ship a new section to newer apps without breaking older ones. Adding a type = an app release.
 */
const AWARD_SECTION_REGISTRY = {
  hero: HeroSection,
  timeline: TimelineSection,
  categories: CategoriesSection,
  sponsors: SponsorsSection,
  rich_text: RichTextSection,
} satisfies Record<string, ComponentType<AwardSectionProps>>;

type KnownAwardSectionType = keyof typeof AWARD_SECTION_REGISTRY;

/** Own keys only — `constructor` / `__proto__` from the wire must not resolve to anything. */
export function resolveAwardSection(type: string): ComponentType<AwardSectionProps> | null {
  return Object.hasOwn(AWARD_SECTION_REGISTRY, type) ? AWARD_SECTION_REGISTRY[type as KnownAwardSectionType] : null;
}
