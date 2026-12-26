import type { AwardCategory, AwardCategoryIcon } from 'src/app/services/award-show.service';

/** What the picker edits. `svg` is kept while another icon is picked, so switching back doesn't lose the upload. */
export interface AwardIconValue {
  /** Null: the app picks one from the title. */
  icon: AwardCategoryIcon | null;
  svg: string | null;
}

export const AUTOMATIC_ICON: AwardIconValue = { icon: null, svg: null };

/** The API's limit (AwardIconSvg). */
export const MAX_ICON_BYTES = 20_000;

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * For staff to paste into an AI tool. Asks for the look of the built-in icons and only for what the API
 * accepts (AwardIconSvg). White would show as solid colour, since the icon is used as a mask.
 */
export const ICON_PROMPT = `Create one SVG icon of: {describe the icon, e.g. a cricket helmet}

It is for a cricket awards app and must match a set of simple line icons.

Style:
- Clean outline icon, front or side view, easy to recognise at 20 pixels.
- Only the main shape and one or two key details. No tiny details, shading, 3D or scenery.
- Centred, filling most of the canvas, with about 2 units of empty space on every side.
- At least 2 units of space between lines, so they don't merge when small.

Technical rules:
- Start with exactly: <svg xmlns="${SVG_NS}" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
- Use only path, circle, ellipse, rect, line, polyline and polygon.
- One colour only. No background, and no white shapes: leave gaps empty instead.
- No text, images, gradients, filters, scripts, animation, <use>, <style> or links.
- Under 5 KB.

Reply with only the SVG code in one code block, so I can save it as icon.svg.`;

/** The app's built-in icons, drawn again here for the picker (app: `CategoryGlyph.tsx`; API: `AwardCategoryIconEnum`). */
const DRAWINGS: [icon: AwardCategoryIcon, label: string, shapes: string][] = [
  [
    'bat',
    'Bat',
    '<path d="m20.5 3.5-4.8 4.8M17 10.5 8.6 18.9a2.6 2.6 0 0 1-3.7 0 2.6 2.6 0 0 1 0-3.7L13.3 6.8Z"/><circle cx="18.5" cy="18.5" r="2"/>',
  ],
  [
    'ball',
    'Ball',
    '<circle cx="12" cy="12" r="8.5"/><path d="M9 4.2c3.2 4.6 3.2 11 0 15.6M13.5 3.7c3 5 3 11.6 0 16.6M6.2 8.7h1.3M6.9 12h1.3M6.2 15.3h1.3M17.7 8.7h1.3M18 12h1.3M17.7 15.3h1.3"/>',
  ],
  ['stumps', 'Stumps', '<path d="M7 21V7M12 21V4M17 21V7"/>'],
  [
    'glove',
    'Glove',
    '<path d="M8 12.5V6a1.5 1.5 0 0 1 3 0v4.5M11 10V4.5a1.5 1.5 0 0 1 3 0V10M14 10.5V6a1.5 1.5 0 0 1 3 0v8.5a6.5 6.5 0 0 1-6.5 6.5c-2.3 0-3.9-1-5.1-3l-2-3.5a1.5 1.5 0 0 1 2.5-1.6L8 15"/>',
  ],
  [
    'all_round',
    'Bat and Ball',
    '<path d="M7 2.5V7M4.5 7h5v11.5a2.5 2.5 0 0 1-5 0Z"/><circle cx="16.8" cy="15.8" r="4.7"/><path d="M15.4 11.5c1.5 2.7 1.5 5.9 0 8.6"/>',
  ],
  [
    'cap',
    'Cap',
    '<path d="M4 14.5C4 9.8 7.5 6.5 12 6.5s7.2 3.1 7.2 7.6"/><path d="M4 14.5c4.6-1.9 10.6-2 15.2-.4l2.3 2.6c-1.6 1.1-3.4 1.2-5.4.7-3.6-.8-7-.8-10.3.2C4.6 17.9 4 16.6 4 14.5ZM12 6.5V5"/>',
  ],
  ['six', 'Six', '<circle cx="12" cy="12" r="9"/><path d="M14 7.2c-2.8.6-4.7 3-4.7 6"/><circle cx="12" cy="13.8" r="2.7"/>'],
  [
    'trophy',
    'Trophy',
    '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 5H4a1 1 0 0 0-1 1v1a4 4 0 0 0 4 4M17 5h3a1 1 0 0 1 1 1v1a4 4 0 0 1-4 4"/>',
  ],
  ['star', 'Star', '<path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9Z"/>'],
  [
    'medal',
    'Medal',
    '<circle cx="12" cy="9" r="5.5"/><circle cx="12" cy="9" r="2"/><path d="M8.6 13.4 7 21l5-2.6 5 2.6-1.6-7.6"/>',
  ],
  ['crown', 'Crown', '<path d="m4.8 15.5-1.6-9 5.3 3.7L12 4.5l3.5 5.7 5.3-3.7-1.6 9ZM5 19.5h14"/>'],
  ['bolt', 'Lightning', '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>'],
];

export const BUILT_IN_ICONS = DRAWINGS.map(([icon, label, shapes]) => ({
  icon,
  label,
  svg: `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`,
}));

/** The drawing of a category's own icon; null when the app picks it. */
export function categoryIconSvg({ icon, icon_svg }: Pick<AwardCategory, 'icon' | 'icon_svg'>): string | null {
  return icon === 'custom' ? icon_svg : (BUILT_IN_ICONS.find((o) => o.icon === icon)?.svg ?? null);
}

/** What the API takes: a drawing only goes with a custom icon. */
export function iconPayload({ icon, svg }: AwardIconValue): Pick<AwardCategory, 'icon' | 'icon_svg'> {
  return { icon, icon_svg: icon === 'custom' ? svg : null };
}

/** Reads an uploaded icon, or says what is wrong with it. The API checks it properly on save. */
export async function readIconFile(file: File): Promise<{ svg: string } | { problem: string }> {
  if (file.size > MAX_ICON_BYTES) return { problem: 'The Icon Is Too Large. Keep It Under 20 KB.' };
  const text = (await file.text()).trim();
  const document = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = document.documentElement;
  // Chrome keeps what it could read of a broken file and notes the error inside.
  if (root.nodeName !== 'svg' || document.querySelector('parsererror')) return { problem: 'Choose a Valid SVG File.' };
  // Icons copied out of a web page don't draw as an image without this.
  return { svg: root.namespaceURI === SVG_NS ? text : text.replace(/<svg(?=[\s>])/, `<svg xmlns="${SVG_NS}"`) };
}
