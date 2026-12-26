import { categoryIconSvg, iconPayload, readIconFile } from './award-icons';

const PATH = '<path d="M1 1h9"/>';
const file = (text: string) => new File([text], 'icon.svg', { type: 'image/svg+xml' });

describe('award icons', () => {
  it('sends a drawing only with a custom icon', () => {
    expect(iconPayload({ icon: 'bat', svg: '<svg/>' })).toEqual({ icon: 'bat', icon_svg: null });
    expect(iconPayload({ icon: 'custom', svg: '<svg/>' })).toEqual({ icon: 'custom', icon_svg: '<svg/>' });
  });

  it('knows which drawing a category shows', () => {
    expect(categoryIconSvg({ icon: null, icon_svg: null })).toBeNull();
    expect(categoryIconSvg({ icon: 'crown', icon_svg: null })).toContain('<svg');
    expect(categoryIconSvg({ icon: 'custom', icon_svg: 'mine' })).toBe('mine');
  });

  it('reads an SVG, adding the namespace it needs to draw', async () => {
    const plain = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${PATH}</svg>`;
    expect(await readIconFile(file(plain))).toEqual({ svg: plain });
    expect(await readIconFile(file(`<svg viewBox="0 0 9 9">${PATH}</svg>`))).toEqual({ svg: plain });
  });

  it('refuses files that are not a small SVG', async () => {
    expect(await readIconFile(file('hello'))).toEqual({ problem: jasmine.stringContaining('Valid SVG') });
    expect(await readIconFile(file('<svg>'))).toEqual({ problem: jasmine.stringContaining('Valid SVG') });
    expect(await readIconFile(file(`<svg>${' '.repeat(20_001)}</svg>`))).toEqual({
      problem: jasmine.stringContaining('20 KB'),
    });
  });
});
