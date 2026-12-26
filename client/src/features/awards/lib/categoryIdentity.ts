import type { CSSProperties } from 'react';

import { luminance } from './awardDisplay';

const ACCENTS = [
  'var(--c-award-accent-1)',
  'var(--c-award-accent-2)',
  'var(--c-award-accent-3)',
  'var(--c-award-accent-4)',
  'var(--c-award-accent-5)',
] as const;

/** A colour needs this luminance to show on a dark stage, and at most this to show on a light one. */
const ACCENT_LUMINANCE = 0.2;

/** A colour staff picked, lightened (or darkened, on a light stage) until it shows. */
function readableAccent(hex: string, onLight: boolean): string {
  let channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const toHex = () => `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const shows = () => (onLight ? luminance(toHex()) <= ACCENT_LUMINANCE : luminance(toHex()) >= ACCENT_LUMINANCE);
  while (!shows()) channels = channels.map((c) => (onLight ? Math.floor(c * 0.9) : c + Math.ceil((255 - c) / 10)));
  return toHex();
}

/**
 * Each category keeps one colour everywhere — lobby card, ballot ring, category page: the one staff picked,
 * else one by its place in the show, so neighbours differ. Decoration only: text and buttons keep app tokens.
 * `onLight` when it sits on a stage with a light ops background (`awardStageIsLight`).
 */
export function categoryAccentStyle(color: string | null, index: number, onLight = false): CSSProperties {
  const byPlace = ACCENTS[Math.max(0, index) % ACCENTS.length];
  // 60% brings all five under ACCENT_LUMINANCE.
  const automatic = onLight ? `color-mix(in srgb, ${byPlace} 60%, black)` : byPlace;
  const accent = color ? readableAccent(color, onLight) : automatic;
  return { '--award-accent': accent } as CSSProperties; // custom properties aren't in CSSProperties' key set
}

/** The built-in icons staff can pick (API `AwardCategoryIconEnum`; drawn again in the backoffice's picker). */
const GLYPH_KINDS = [
  'bat',
  'ball',
  'stumps',
  'glove',
  'all_round',
  'cap',
  'six',
  'trophy',
  'star',
  'medal',
  'crown',
  'bolt',
] as const;
export type CategoryGlyphKind = (typeof GLYPH_KINDS)[number];

/** First match wins. Titles are free text from ops, so anything unknown gets the trophy. */
const TITLE_GLYPHS: [RegExp, CategoryGlyphKind][] = [
  [/all[\s-]?round/i, 'all_round'],
  [/captain|skipper/i, 'cap'],
  [/player of|mvp/i, 'trophy'],
  [/yorker|hat[\s-]?trick/i, 'stumps'],
  [/bowl|wicket(?!.?keep)|spinner|pacer/i, 'ball'],
  [/keep|field|catch/i, 'glove'],
  [/\bsix(es)?\b/i, 'six'],
  [/bat(s|t|ter|ting)?|hitter|runs?\b|striker/i, 'bat'],
  [/emerging|young|rising|spirit|debut|legend/i, 'star'],
];

/** The icon staff picked, else one that suits the title. */
export function categoryGlyphKind({ icon, title }: { icon: string | null; title: string }): CategoryGlyphKind {
  return (
    GLYPH_KINDS.find((kind) => kind === icon) ?? TITLE_GLYPHS.find(([pattern]) => pattern.test(title))?.[1] ?? 'trophy'
  );
}
