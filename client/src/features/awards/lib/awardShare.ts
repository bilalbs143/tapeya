import { buildHttpsDeepLink } from '@/shared/lib/deepLinks';

import type { AwardCategory, AwardNominee, AwardShow } from '../model/schemas';
import { awardsRoutes } from '../routes';

/** What the share sheet previews and sends. `text` is the message; `url` goes on its own line. */
export type AwardSharePayload = {
  /** Sheet heading, e.g. "Share Fahad Ali". */
  heading: string;
  /** Preview line under the heading. */
  caption: string;
  avatarUrl: string | null;
  avatarName: string;
  text: string;
  url: string;
};

type Show = Pick<AwardShow, 'slug' | 'name' | 'votingOpen'>;

export function showSharePayload(show: Show): AwardSharePayload {
  return {
    heading: 'Share This Show',
    caption: show.name,
    avatarUrl: null,
    avatarName: show.name,
    text: show.votingOpen
      ? `Voting is open for ${show.name}. Pick your favourites on Tapeya!`
      : `Check out ${show.name} on Tapeya.`,
    url: buildHttpsDeepLink(awardsRoutes.show(show.slug)),
  };
}

export function categorySharePayload(show: Show, category: Pick<AwardCategory, 'id' | 'title'>): AwardSharePayload {
  return {
    heading: 'Share This Category',
    caption: `${category.title} · ${show.name}`,
    avatarUrl: null,
    avatarName: category.title,
    text: show.votingOpen
      ? `Who gets your vote for ${category.title}? Vote now in ${show.name} on Tapeya.`
      : `${category.title} · ${show.name} on Tapeya.`,
    url: buildHttpsDeepLink(awardsRoutes.category(show.slug, category.id)),
  };
}

/**
 * Nominee link — opens the category on this player's card. `pick` is the viewer's own vote, worded as
 * "I voted for…"; otherwise it reads as a call to vote, which is what nominees share with their fans.
 */
export function nomineeSharePayload(
  show: Show,
  category: Pick<AwardCategory, 'id' | 'title'>,
  nominee: Pick<AwardNominee, 'id' | 'displayName' | 'avatarUrl'>,
  { pick = false }: { pick?: boolean } = {}
): AwardSharePayload {
  const name = nominee.displayName;
  let text = `${name} is nominated for ${category.title} in ${show.name}.`;
  if (show.votingOpen) {
    text = pick
      ? `I voted for ${name} as ${category.title} in ${show.name}. Cast your vote on Tapeya!`
      : `Vote for ${name} as ${category.title} in ${show.name} on Tapeya!`;
  }
  return {
    heading: pick ? 'Share Your Pick' : `Share ${name}`,
    caption: `${category.title} · ${show.name}`,
    avatarUrl: nominee.avatarUrl,
    avatarName: name,
    text,
    url: buildHttpsDeepLink(awardsRoutes.nominee(show.slug, category.id, nominee.id)),
  };
}

/** `https://wa.me/?text=` — WhatsApp opens its own chat picker. */
export function whatsAppShareUrl(payload: Pick<AwardSharePayload, 'text' | 'url'>): string {
  return `https://wa.me/?text=${encodeURIComponent(`${payload.text}\n${payload.url}`)}`;
}
