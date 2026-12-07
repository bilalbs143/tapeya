import { TABLER_ICONS_PICK, tablerPickNames } from './tabler-icons.pick';

/**
 * Bound / dynamic icon names found in templates (`[name]="…"`).
 * Keep in sync when adding new bound icons — full HTML scan: `npm run check:icons`.
 */
const BOUND_OR_DYNAMIC_NAMES = [
  'moon',
  'sun',
  'upload',
  'file-download',
  'eye',
  'eye-off',
  'arrow-up',
  'arrow-down',
  'search-off',
  'inbox',
  'alert-circle',
] as const;

describe('TABLER_ICONS_PICK', () => {
  it('registers every known bound / dynamic icon name', () => {
    const names = tablerPickNames();
    for (const required of BOUND_OR_DYNAMIC_NAMES) {
      expect(names.has(required)).withContext(`missing Icon for"${required}"`).toBeTrue();
    }
    expect(Object.keys(TABLER_ICONS_PICK).length).toBeGreaterThan(70);
  });
});
