import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CategoryGlyph } from './CategoryGlyph';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h9" fill="url(#a)"/></svg>';
const draw = (icon: string | null, iconSvg: string | null) =>
  render(<CategoryGlyph category={{ title: 'Best Batsman', icon, iconSvg }} />).container;

describe('CategoryGlyph', () => {
  it('never puts an uploaded icon in the page as markup, only as an encoded image', () => {
    const view = draw('custom', SVG);
    expect(view.querySelector('svg')).toBeNull();
    expect(view.innerHTML).not.toContain('M1 1h9');
  });

  it('falls back to a built-in icon when the upload is missing or another icon is picked', () => {
    expect(draw('custom', null).querySelector('svg')).not.toBeNull();
    expect(draw('crown', SVG).querySelector('svg')).not.toBeNull();
  });
});
