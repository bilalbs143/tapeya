import { describe, expect, it } from 'vitest';

import { categorySharePayload, nomineeSharePayload, showSharePayload, whatsAppShareUrl } from './awardShare';

const show = { slug: 'fan-awards-2026', name: 'Tapeya Fan Awards 2026', votingOpen: true };
const category = { id: 12, title: 'Batter of the Year' };
const nominee = { id: 45, displayName: 'Ali Khan', avatarUrl: null };

describe('award share payloads', () => {
  it('links show, category and nominee by path', () => {
    expect(showSharePayload(show).url).toMatch(/\/awards\/fan-awards-2026$/);
    expect(categorySharePayload(show, category).url).toMatch(/\/awards\/fan-awards-2026\/c\/12$/);
    expect(nomineeSharePayload(show, category, nominee).url).toMatch(/\/awards\/fan-awards-2026\/c\/12\/n\/45$/);
  });

  it('asks for votes while voting is open, and words your own pick as such', () => {
    expect(nomineeSharePayload(show, category, nominee).text).toBe(
      'Vote for Ali Khan as Batter of the Year in Tapeya Fan Awards 2026 on Tapeya!'
    );
    const pick = nomineeSharePayload(show, category, nominee, { pick: true });
    expect(pick.heading).toBe('Share Your Pick');
    expect(pick.text).toMatch(/^I voted for Ali Khan/);
    expect(nomineeSharePayload({ ...show, votingOpen: false }, category, nominee).text).toBe(
      'Ali Khan is nominated for Batter of the Year in Tapeya Fan Awards 2026.'
    );
  });

  it('puts text and link in one encoded WhatsApp message', () => {
    expect(whatsAppShareUrl({ text: 'Vote & win', url: 'https://x.test/a' })).toBe(
      'https://wa.me/?text=Vote%20%26%20win%0Ahttps%3A%2F%2Fx.test%2Fa'
    );
  });
});
