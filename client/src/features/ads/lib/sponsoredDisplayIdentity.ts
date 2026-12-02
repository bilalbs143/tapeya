import type { SponsoredBrand } from '../model/schemas';

type AuthorLike = {
  name: string;
  avatarUrl: string | null;
  isOfficial?: boolean | undefined;
};

export type SponsoredDisplayIdentity = {
  name: string;
  avatarUrl: string | null;
  isOfficial: boolean;
  /** False when brand override is active — do not link to the technical author. */
  linkToProfile: boolean;
};

/** Prefer the brand partner's name/logo over the technical post author when the post is a brand ad. */
export function sponsoredDisplayIdentity(
  brand: SponsoredBrand | null | undefined,
  author: AuthorLike
): SponsoredDisplayIdentity {
  if (brand) {
    return {
      name: brand.name,
      avatarUrl: brand.logoUrl,
      isOfficial: false,
      linkToProfile: false,
    };
  }

  return {
    name: author.name,
    avatarUrl: author.avatarUrl,
    isOfficial: Boolean(author.isOfficial),
    linkToProfile: true,
  };
}
