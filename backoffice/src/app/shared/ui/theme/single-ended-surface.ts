/**
 * Aura v2 writes most neutral tokens as `light-dark({surface.200}, {surface.700})`
 * and lets the browser pick a side from `color-scheme`.
 *
 * Tapeya's `surface.*` scale points at `var(--n-*)`, which ALREADY flips under
 * `html.dark-theme` (n-00 = card surface, n-90 = ink in both modes). With
 * `color-scheme: dark` the browser then takes the dark side too — a double flip:
 * table borders, datepicker/inputnumber buttons, secondary buttons, tags, toggles
 * and toasts all rendered near-white in dark mode.
 *
 * This walks a token tree and, for every `light-dark(a, b)` that reads the
 * surface scale (or a semantic that resolves through it), keeps only `a`.
 * Status hues (`{green.500}`, `color-mix(...)`, primary palette) are left alone —
 * those are fixed palettes that genuinely need both sides.
 */
type TokenTree = { [key: string]: string | number | TokenTree };

const FLIPPING_REF = /\{(surface|content|text|form\.field)\./;

function splitLightDark(value: string): [string, string] | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('light-dark(') || !trimmed.endsWith(')')) {
    return null;
  }
  const inner = trimmed.slice('light-dark('.length, -1);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()];
    }
  }
  return null;
}

/** Returns only the leaves that changed, so the result can be merged over Aura. */
export function singleEndedSurfaceTokens<T extends object>(tree: T | undefined): Partial<T> {
  return collapse(tree as TokenTree | undefined) as Partial<T>;
}

function collapse(tree: TokenTree | undefined): TokenTree {
  const out: TokenTree = {};
  if (!tree) {
    return out;
  }
  for (const [key, value] of Object.entries(tree)) {
    if (value && typeof value === 'object') {
      const nested = collapse(value);
      if (Object.keys(nested).length) {
        out[key] = nested;
      }
      continue;
    }
    if (typeof value !== 'string' || !FLIPPING_REF.test(value)) {
      continue;
    }
    const sides = splitLightDark(value);
    if (sides) {
      out[key] = sides[0];
    }
  }
  return out;
}
