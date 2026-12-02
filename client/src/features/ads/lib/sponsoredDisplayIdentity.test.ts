import { describe, expect, it } from 'vitest';

import type { SponsoredBrand } from '../model/schemas';
import { sponsoredDisplayIdentity } from './sponsoredDisplayIdentity';

const author = {
  name: 'Faisal Mehmood',
  avatarUrl: 'https://cdn.example/faisal.jpg',
  isOfficial: false,
};

const brand: SponsoredBrand = {
  name: 'TM Sports',
  logoUrl: 'https://cdn.example/tm.png',
  partnerId: 9,
  title: null,
  disclosureLabel: null,
  cta: null,
};

describe('sponsoredDisplayIdentity', () => {
  it('prefers brand name and logo over the linked author', () => {
    expect(sponsoredDisplayIdentity(brand, author)).toEqual({
      name: 'TM Sports',
      avatarUrl: 'https://cdn.example/tm.png',
      isOfficial: false,
      linkToProfile: false,
    });
  });

  it('keeps the brand name without falling back to the author avatar when the logo is missing', () => {
    expect(sponsoredDisplayIdentity({ ...brand, logoUrl: null }, author)).toEqual({
      name: 'TM Sports',
      avatarUrl: null,
      isOfficial: false,
      linkToProfile: false,
    });
  });

  it('falls back to the author when there is no brand', () => {
    expect(sponsoredDisplayIdentity(null, { ...author, isOfficial: true })).toEqual({
      name: 'Faisal Mehmood',
      avatarUrl: 'https://cdn.example/faisal.jpg',
      isOfficial: true,
      linkToProfile: true,
    });
  });
});
