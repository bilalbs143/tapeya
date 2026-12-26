import type { ComponentType, CSSProperties } from 'react';

import {
  AllRoundIcon,
  AwardsIcon,
  BoltIcon,
  CapIcon,
  CricketBallIcon,
  CricketBatIcon,
  CrownIcon,
  GloveIcon,
  type IconSize,
  SixIcon,
  StarIcon,
  StumpsIcon,
  TrophyIcon,
} from '@/shared/ui/icons';

import { type CategoryGlyphKind, categoryGlyphKind } from '../lib/categoryIdentity';
import type { AwardCategory } from '../model/schemas';

const GLYPH: Record<CategoryGlyphKind, ComponentType<{ size?: IconSize }>> = {
  bat: CricketBatIcon,
  ball: CricketBallIcon,
  stumps: StumpsIcon,
  glove: GloveIcon,
  all_round: AllRoundIcon,
  cap: CapIcon,
  six: SixIcon,
  trophy: TrophyIcon,
  star: StarIcon,
  medal: AwardsIcon,
  crown: CrownIcon,
  bolt: BoltIcon,
};

/** The category's icon in its accent colour. Decorative; needs `--award-accent` on an ancestor. */
export function CategoryGlyph({ category }: { category: Pick<AwardCategory, 'title' | 'icon' | 'iconSvg'> }) {
  const Icon = GLYPH[categoryGlyphKind(category)];
  return (
    <span
      aria-hidden
      className="border-award-accent/45 bg-award-accent/15 text-award-accent grid h-11 w-11 shrink-0 place-items-center rounded-full border"
    >
      {category.icon === 'custom' && category.iconSvg ? <CustomGlyph svg={category.iconSvg} /> : <Icon size="md" />}
    </span>
  );
}

/**
 * An uploaded icon, used only as a mask: it takes the accent colour like the others, and an SVG drawn as
 * an image can't run scripts or load anything.
 */
function CustomGlyph({ svg }: { svg: string }) {
  const mask = `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`;
  return <span className="h-5 w-5 bg-current" style={{ mask, WebkitMask: mask } satisfies CSSProperties} />;
}
