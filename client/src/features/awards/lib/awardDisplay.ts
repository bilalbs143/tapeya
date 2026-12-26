import type { CSSProperties } from 'react';

import type { BadgeVariant } from '@/shared/ui/Badge';

import type { AwardCategory, AwardHubCard, AwardNominee, AwardShow, AwardTheme, AwardTimeline } from '../model/schemas';

type StatusMeta = { label: string; tone: BadgeVariant };

const COMING_SOON: StatusMeta = { label: 'Coming Soon', tone: 'neutral' };
const VOTING_CLOSED: StatusMeta = { label: 'Voting Closed', tone: 'warning' };
const WINNERS_SOON: StatusMeta = { label: 'Winners Soon', tone: 'brand' };

/** Status pill copy + tone (hub cards and hero). Unknown statuses get no pill. */
const STATUS: Partial<Record<string, StatusMeta>> = {
  published: COMING_SOON,
  voting_open: { label: 'Voting Open', tone: 'positive' },
  voting_closed: VOTING_CLOSED,
  announced: { label: 'Winners Announced', tone: 'gold' },
  archived: { label: 'Past Show', tone: 'neutral' },
};

export function awardStatusMeta({
  status,
  votingOpen,
  timeline,
  resultsVisible,
}: {
  status: string;
  votingOpen: boolean;
  timeline: Pick<AwardTimeline, 'votingOpensAt'>;
  resultsVisible: boolean;
}): StatusMeta | null {
  if (status === 'announced' && !resultsVisible) return WINNERS_SOON;
  // Status says voting_open but the window has not started / already ended (scheduler lag).
  if (status === 'voting_open' && !votingOpen) {
    const opensAt = timeline.votingOpensAt ? Date.parse(timeline.votingOpensAt) : NaN;
    return opensAt > Date.now() ? COMING_SOON : VOTING_CLOSED;
  }
  return STATUS[status] ?? null;
}

/** App defaults — for stages that don't belong to one show (hub intro, share preview). */
export const NO_AWARD_THEME: AwardTheme = { primary: null, secondary: null, background: null, text: null };

/** Relative luminance of a pre-validated `#RRGGBB`. */
export function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * Award stages are navy chrome in both app themes. A custom ops background above 0.179 luminance
 * (where black and white text contrast cross) is light, so the stage switches to the light token set.
 */
export function awardStageIsLight(theme: Pick<AwardTheme, 'background'>): boolean {
  return theme.background != null && luminance(theme.background) > 0.179;
}

/**
 * Show theme as scoped CSS variables, consumed by `bg-award-stage` / `bg-award-sheen` and the stage
 * title. Unset colours are left out so each utility falls back to app tokens on the element itself.
 * Colours are pre-validated `#RRGGBB` (see `themeSchema`). The ops text colour only applies on an ops
 * background — on the default navy stage it could be unreadable.
 */
export function awardThemeStyle(theme: AwardTheme): CSSProperties {
  const style: Record<string, string> = {};
  if (theme.primary) style['--award-primary'] = theme.primary;
  if (theme.secondary) style['--award-secondary'] = theme.secondary;
  if (theme.background) {
    style['--award-stage'] = theme.background;
    if (theme.text) style['--award-title'] = theme.text;
  }
  return style as CSSProperties; // custom properties aren't in CSSProperties' key set
}

type PhaseInput = Pick<AwardShow, 'status' | 'votingOpen' | 'timeline' | 'resultsVisible'>;

/** 0 before voting · 1 voting · 2 counting (closed, results pending) · 3 results out. */
export type AwardPhase = 0 | 1 | 2 | 3;

export function awardPhase(show: PhaseInput, now = Date.now()): AwardPhase {
  switch (show.status) {
    case 'announced':
    case 'archived':
      // A ceremony show is announced before its first winner is revealed.
      return show.resultsVisible ? 3 : 2;
    case 'voting_closed':
      return 2;
    case 'voting_open': {
      if (show.votingOpen) return 1;
      const opensAt = show.timeline.votingOpensAt ? Date.parse(show.timeline.votingOpensAt) : NaN;
      return opensAt > now ? 0 : 2;
    }
    default:
      return 0;
  }
}

/**
 * When the server's `voting_open` answer is due to change (ms), or null when it won't by itself.
 * May already be past: the server is then a moment behind this phone's clock.
 */
export function nextVotingChangeAt(show: PhaseInput, now = Date.now()): number | null {
  if (show.status !== 'voting_open') return null;
  const opensAt = show.timeline.votingOpensAt ? Date.parse(show.timeline.votingOpensAt) : NaN;
  const closesAt = show.timeline.votingClosesAt ? Date.parse(show.timeline.votingClosesAt) : NaN;
  if (show.votingOpen) return Number.isNaN(closesAt) ? null : closesAt;
  return Number.isNaN(opensAt) || closesAt <= now ? null : opensAt;
}

/** `4d 6h`, `5h 12m`, `9m` — mono timer copy. */
function formatSpan(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}

/** Hero countdown: `Voting Closes In · 4d 6h`, or when voting opens. Null outside those windows. */
export function awardCountdown(show: PhaseInput, now = Date.now()): { label: string; value: string } | null {
  const phase = awardPhase(show, now);
  const target = phase === 1 ? show.timeline.votingClosesAt : phase === 0 ? show.timeline.votingOpensAt : null;
  const at = target ? Date.parse(target) : NaN;
  if (!(at > now)) return null;
  return { label: phase === 1 ? 'Voting Closes In' : 'Voting Opens In', value: formatSpan(at - now) };
}

export type CountdownPart = { value: string; unit: string };

/**
 * The countdown as scoreboard digits: the two units that matter (`04 Days · 06 Hrs`, then `05 Hrs · 12 Min`).
 * Same window and rounding as {@link awardCountdown}.
 */
export function awardCountdownParts(
  show: PhaseInput,
  now = Date.now()
): { label: string; value: string; parts: CountdownPart[] } | null {
  const countdown = awardCountdown(show, now);
  if (!countdown) return null;
  const UNITS: Record<string, [string, string]> = { d: ['Day', 'Days'], h: ['Hr', 'Hrs'], m: ['Min', 'Min'] };
  const parts = countdown.value.split(' ').flatMap((token) => {
    const n = parseInt(token, 10);
    const unit = UNITS[token.slice(-1)];
    return unit ? [{ value: String(n).padStart(2, '0'), unit: n === 1 ? unit[0] : unit[1] }] : [];
  });
  return { ...countdown, parts };
}

/** `Ali Khan` → `AK`, for players without a photo. */
export function nomineeInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** Player line under a name: `All Rounder · Lahore`; null when the profile has neither. */
export function nomineeMeta(nominee: Pick<AwardNominee, 'playingRole' | 'city'>): string | null {
  return [nominee.playingRole, nominee.city].filter(Boolean).join(' · ') || null;
}

const DAY_MS = 86_400_000;

/** The third figure on a hub card: time left (`urgent` on the last day), or when it was decided. */
export function awardClock(
  show: PhaseInput,
  now = Date.now()
): { label: string; value: string; urgent: boolean } | null {
  const phase = awardPhase(show, now);
  if (phase === 2) return { label: 'Winners', value: 'Soon', urgent: false };
  if (phase === 3) {
    const announced = parseDate(show.timeline.announcedAt);
    // Short enough for a third of a small phone: the day this year, the month and year before that.
    const thisYear = announced?.getFullYear() === new Date(now).getFullYear();
    const day = announced?.toLocaleDateString(
      undefined,
      thisYear ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' }
    );
    return day ? { label: 'Announced', value: day, urgent: false } : null;
  }
  const countdown = awardCountdown(show, now);
  if (!countdown) return null;
  const closesAt = Date.parse(show.timeline.votingClosesAt ?? '');
  return {
    label: phase === 1 ? 'Closes In' : 'Opens In',
    value: countdown.value,
    urgent: phase === 1 && closesAt - now < DAY_MS,
  };
}

/** Whether this viewer has voted in every fan-vote category of the show. */
export function ballotDone({ ballot }: Partial<Pick<AwardHubCard, 'ballot'>>): boolean {
  return ballot != null && ballot.voted >= ballot.total;
}

/** This viewer's progress, `1 of 3 Voted`. Nothing until the first vote: a zero only nags. */
export function ballotLine(card: Pick<AwardHubCard, 'votingOpen' | 'ballot'>): string | null {
  const { votingOpen, ballot } = card;
  if (!votingOpen || !ballot || ballot.voted === 0) return null;
  return ballotDone(card) ? 'All Votes In' : `${ballot.voted} of ${ballot.total} Voted`;
}

/** The hub poster's button. */
export function awardCardCta(show: PhaseInput & Partial<Pick<AwardHubCard, 'ballot'>>): string {
  const phase = awardPhase(show);
  if (phase === 3) return 'See Winners';
  if (phase !== 1 || ballotDone(show)) return 'View Show';
  return show.ballot && show.ballot.voted > 0 ? 'Continue Voting' : 'Vote Now';
}

function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** `Dec 12`, with the year when it isn't this one. */
export function formatAwardDay(iso: string | null | undefined, now = Date.now()): string | null {
  const d = parseDate(iso);
  if (!d) return null;
  const thisYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  });
}

/** `Dec 12, 9:00 PM`, for the moment coming up next. */
export function formatAwardMoment(iso: string | null | undefined): string | null {
  return (
    parseDate(iso)?.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) ??
    null
  );
}

/** `3 Categories · 12 Nominees`; null before the first category. */
export function awardStats(categories: number, nominees: number): string | null {
  if (categories === 0) return null;
  const parts = [`${categories} ${categories === 1 ? 'Category' : 'Categories'}`];
  if (nominees > 0) parts.push(`${nominees} ${nominees === 1 ? 'Nominee' : 'Nominees'}`);
  return parts.join(' · ');
}

/** Share of the category's votes, 0–100, for the results bar. */
export function voteShare(count: number | null, total: number): number {
  if (count == null || total <= 0) return 0;
  return Math.round((count / total) * 100);
}

/** Revealed fan-vote categories list by rank (winners first); otherwise keep the ops order. */
export function orderNominees(nominees: AwardNominee[], revealed: boolean): AwardNominee[] {
  if (!revealed) return nominees;
  return [...nominees].sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    return (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);
  });
}

/** `Ali Khan`, or `Ali Khan and Bilal Ahmed` for joint winners (ops can split a tie). */
export function winnerNames(winners: Pick<AwardNominee, 'displayName'>[]): string {
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(winners.map((w) => w.displayName));
}

/** Only http(s) sponsor links are opened. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  const raw = url?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Split ops copy on blank lines; single newlines stay as line breaks (`whitespace-pre-line`). */
export function richTextParagraphs(body: unknown): string[] {
  if (typeof body !== 'string') return [];
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

const CARD_WIDTH_MAX = 320;
/** Room above and below for the active card's ring and shadow. */
const CARD_MARGIN_Y = 16;

/**
 * Card width for the box the cards slide in: the tallest 3:4 card that fits its height, at most 64% of its width
 * (so neighbours peek in) and {@link CARD_WIDTH_MAX}. Null when the box has no size yet.
 */
export function spotlightCardWidth(boxWidth: number, boxHeight: number): number | null {
  const fit = Math.min(boxWidth * 0.64, CARD_WIDTH_MAX, ((boxHeight - CARD_MARGIN_Y) * 3) / 4);
  return fit > 0 ? Math.floor(fit) : null;
}

/** Stage artwork for a category page: the category's own, else the show's. */
export function stageArtworkFor(
  show: Pick<AwardShow, 'stageArtworkUrl'>,
  category: Pick<AwardCategory, 'stageArtworkUrl'>
): string | null {
  return category.stageArtworkUrl ?? show.stageArtworkUrl;
}
