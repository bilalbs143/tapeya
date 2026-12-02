/** `4xs`–`2xs` sit inside controls and badges (checkbox tick, row links); `2xl`/`3xl` are hero glyphs. */
export type IconSize = '4xs' | '3xs' | '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

export const ICON_SIZE_PX: Record<IconSize, number> = {
  '4xs': 10,
  '3xs': 12,
  '2xs': 14,
  xs: 16,
  sm: 18,
  md: 20,
  lg: 24,
  xl: 28,
  '2xl': 32,
  '3xl': 36,
};

/**
 * Optical stroke compensation (docs/APP_UI_KIT.md §5.1). Each glyph keeps its own
 * tuned base weight at `md`; small icons get heavier, large ones lighter, so the
 * set reads as one weight across sizes.
 */
const STROKE_SCALE: Record<IconSize, number> = {
  '4xs': 1.35,
  '3xs': 1.28,
  '2xs': 1.2,
  xs: 1.15,
  sm: 1.06,
  md: 1,
  lg: 0.94,
  xl: 0.9,
  '2xl': 0.86,
  '3xl': 0.82,
};

export function iconStroke(size: IconSize, base: number): number {
  return Math.round(base * STROKE_SCALE[size] * 100) / 100;
}

export type IconProps = {
  size?: IconSize;
  className?: string;
  'aria-label'?: string;
  'aria-hidden'?: boolean;
};

/** Per-call-site `strokeWidth` — same glyph, different optical weight. */
export type StrokeIconProps = IconProps & {
  strokeWidth?: number;
};

type IconA11yAttrs = {
  'aria-label'?: string;
  'aria-hidden'?: boolean;
};

/** Decorative unless `aria-label` is set. */
export function iconA11yProps({
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
}: Pick<IconProps, 'aria-label' | 'aria-hidden'>): IconA11yAttrs {
  if (ariaLabel) {
    const attrs: IconA11yAttrs = { 'aria-label': ariaLabel };
    if (ariaHidden !== undefined) attrs['aria-hidden'] = ariaHidden;
    return attrs;
  }
  return { 'aria-hidden': ariaHidden ?? true };
}
