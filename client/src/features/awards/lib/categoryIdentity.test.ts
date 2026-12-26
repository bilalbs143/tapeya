import { describe, expect, it } from 'vitest';

import { luminance } from './awardDisplay';
import { categoryAccentStyle, categoryGlyphKind } from './categoryIdentity';

describe('categoryIdentity', () => {
  it('gives neighbours different accents and wraps around', () => {
    expect(categoryAccentStyle(null, 0)).not.toEqual(categoryAccentStyle(null, 1));
    expect(categoryAccentStyle(null, 5)).toEqual(categoryAccentStyle(null, 0));
    expect(categoryAccentStyle(null, -1)).toEqual(categoryAccentStyle(null, 0));
  });

  it('keeps the colour staff picked wherever the category sits, lightening one too dark to see', () => {
    expect(categoryAccentStyle('#a78bfa', 0)).toEqual({ '--award-accent': '#a78bfa' });
    expect(categoryAccentStyle('#a78bfa', 3)).toEqual(categoryAccentStyle('#a78bfa', 0));
    const lightened = (categoryAccentStyle('#000080', 0) as Record<string, string>)['--award-accent'] ?? '';
    expect(lightened).toMatch(/^#[0-9a-f]{6}$/);
    expect(luminance(lightened)).toBeGreaterThanOrEqual(0.2);
  });

  it('darkens colours on a light stage', () => {
    const accent = (color: string | null) =>
      (categoryAccentStyle(color, 0, true) as Record<string, string>)['--award-accent'] ?? '';
    expect(accent('#1a1a1a')).toBe('#1a1a1a');
    for (const bright of ['#9ed84a', '#ffffff']) expect(luminance(accent(bright))).toBeLessThanOrEqual(0.2);
    expect(accent(null)).toContain('black');
  });

  it.each([
    ['Best Batsman', 'bat'],
    ['Batter of the Year', 'bat'],
    ['Most Sixes', 'six'],
    ['Six Hitter of the Year', 'six'],
    ['Yorker King', 'stumps'],
    ['Captain of the Year', 'cap'],
    ['Bowler of the Year', 'ball'],
    ['Best Wicketkeeper', 'glove'],
    ['Best Fielder', 'glove'],
    ['Best All-Rounder', 'all_round'],
    ['Spirit of Cricket', 'star'],
    ['Something Else', 'trophy'],
  ])('%s → %s', (title, kind) => {
    expect(categoryGlyphKind({ icon: null, title })).toBe(kind);
  });

  it('uses the icon staff picked, and the title when the app does not know it', () => {
    expect(categoryGlyphKind({ icon: 'crown', title: 'Best Batsman' })).toBe('crown');
    expect(categoryGlyphKind({ icon: 'helmet_2030', title: 'Best Batsman' })).toBe('bat');
    expect(categoryGlyphKind({ icon: 'custom', title: 'Best Batsman' })).toBe('bat');
  });
});
