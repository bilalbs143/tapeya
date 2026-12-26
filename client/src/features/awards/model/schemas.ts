import { z } from 'zod';

/**
 * Fan Awards app contract — docs/FAN_AWARDS_IMPLEMENTATION_PLAN.md "API contract (as built) → App".
 * Each schema parses the snake_case wire and transforms straight into the camelCase domain type
 * the UI consumes (types are `z.output`, so they can't drift from the parser).
 *
 * Identity fields (ids, names, slug, status) are strict. Cosmetic / optional fields fall back via
 * `.catch()` so one bad value from ops can't blank the whole page.
 */

const optionalText = z.string().nullable().catch(null);
const optionalNumber = z.number().nullable().catch(null);

/** Server validates `#RRGGBB`; anything else is dropped so it can never reach a `style` attribute. */
const hexColour = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .nullable()
  .catch(null);

/** `theme` is `{}` when unset. */
const themeSchema = z
  .object({ primary: hexColour, secondary: hexColour, background: hexColour, text: hexColour })
  .catch({ primary: null, secondary: null, background: null, text: null });
export type AwardTheme = z.output<typeof themeSchema>;

const timelineSchema = z
  .object({ voting_opens_at: optionalText, voting_closes_at: optionalText, announced_at: optionalText })
  .catch({ voting_opens_at: null, voting_closes_at: null, announced_at: null })
  .transform((t) => ({
    votingOpensAt: t.voting_opens_at,
    votingClosesAt: t.voting_closes_at,
    announcedAt: t.announced_at,
  }));
export type AwardTimeline = z.output<typeof timelineSchema>;

/**
 * Fields shared by hub cards and the show header. `voting_open` is the server's truth (status is
 * `voting_open` AND now is inside the window); a missing flag fails safe to closed.
 */
const showSummaryShape = {
  slug: z.string(),
  name: z.string(),
  cover_url: optionalText,
  /** `published` · `voting_open` · `voting_closed` · `announced` · `archived` — kept open for new statuses. */
  status: z.string(),
  voting_open: z.boolean().catch(false),
  /** Any winner is public. False between a ceremony show's announcement and its first reveal. */
  results_visible: z.boolean().optional().catch(undefined),
  theme: themeSchema,
  timeline: timelineSchema,
};

function toShowSummary(w: z.output<z.ZodObject<typeof showSummaryShape>>) {
  return {
    slug: w.slug,
    name: w.name,
    coverUrl: w.cover_url,
    status: w.status,
    votingOpen: w.voting_open,
    resultsVisible: w.results_visible ?? (w.status === 'announced' || w.status === 'archived'),
    theme: w.theme,
    timeline: w.timeline,
  };
}

// ─── Hub ────────────────────────────────────────────────────────────────────

const hubCount = z.number().catch(0);

/** The extras fall back to empty, so a card from an older API still opens its show. */
const hubCardSchema = z
  .object({
    ...showSummaryShape,
    categories_count: hubCount,
    nominees_count: hubCount,
    /** This viewer's progress; null unless the show is taking votes. */
    ballot: z
      .object({ voted: z.number(), total: z.number().positive() })
      .nullish()
      .catch(null)
      .transform((ballot) => ballot ?? null),
  })
  .transform((w) => ({
    ...toShowSummary(w),
    categoriesCount: w.categories_count,
    nomineesCount: w.nominees_count,
    ballot: w.ballot,
  }));
export type AwardHubCard = z.output<typeof hubCardSchema>;

export const awardsHubSchema = z.object({ current: z.array(hubCardSchema), past: z.array(hubCardSchema) });
export type AwardsHub = z.output<typeof awardsHubSchema>;

// ─── Show document ──────────────────────────────────────────────────────────

const sponsorSchema = z
  .object({ id: z.number(), name: z.string(), logo_url: optionalText, url: optionalText })
  .transform((w) => ({ id: w.id, name: w.name, logoUrl: w.logo_url, url: w.url }));
export type AwardSponsor = z.output<typeof sponsorSchema>;

/** Sponsors are decoration — a malformed list drops the logos, not the show. */
const sponsorsSchema = z.array(sponsorSchema).catch([]);

/** `vote_count` / `rank` / `is_winner` are null until the category's results are visible. */
const nomineeSchema = z
  .object({
    id: z.number(),
    display_name: optionalText,
    avatar_url: optionalText,
    /** Public profile details; null when the player hasn't set them (or on an older API). */
    playing_role: optionalText,
    city: optionalText,
    vote_count: optionalNumber,
    rank: optionalNumber,
    is_winner: z.boolean().catch(false),
  })
  .transform((w) => ({
    id: w.id,
    displayName: w.display_name?.trim() || 'Player',
    avatarUrl: w.avatar_url,
    playingRole: w.playing_role?.trim() || null,
    city: w.city?.trim() || null,
    voteCount: w.vote_count,
    rank: w.rank,
    isWinner: w.is_winner,
  }));
export type AwardNominee = z.output<typeof nomineeSchema>;

const categorySchema = z
  .object({
    id: z.number(),
    title: z.string(),
    description: optionalText,
    /** This category's own stage artwork; null uses the show's (see `stageArtworkFor`). */
    stage_artwork_url: optionalText,
    /** Icon staff picked; null (or a name this app doesn't know) picks one from the title. */
    icon: optionalText,
    /** The drawing when `icon` is `custom`, cleaned by the API. */
    icon_svg: optionalText,
    /** Colour staff picked; null gives it one by its place in the show. */
    color: hexColour,
    /** `fan_vote` · `curated` — kept open for new modes (no vote controls for unknown ones). */
    decision_mode: z.string(),
    /** Results (winner, counts, rank) are visible. Fails safe to hidden. */
    revealed: z.boolean().catch(false),
    nominees: z.array(nomineeSchema),
    sponsors: sponsorsSchema,
  })
  .transform(({ decision_mode, stage_artwork_url, icon_svg, ...rest }) => ({
    ...rest,
    decisionMode: decision_mode,
    iconSvg: icon_svg,
    stageArtworkUrl: stage_artwork_url,
  }));
export type AwardCategory = z.output<typeof categorySchema>;

const sectionSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  type: z.string(),
  props: z.record(z.string(), z.unknown()).catch({}),
});
export type AwardSection = z.output<typeof sectionSchema>;

/**
 * Sections are parsed one by one: a malformed entry is dropped instead of failing the whole show,
 * the same way unknown types are skipped at render time (design §5 — old apps keep working).
 */
const sectionsSchema = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const parsed = sectionSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  })
);

const showSchema = z
  .object({
    ...showSummaryShape,
    id: z.number(),
    description: optionalText,
    /** Public Reverb channel for ceremony reveals; null when the ceremony is off. */
    realtime_channel: optionalText,
    /** Background art tinted into the award stage; a category may override it. */
    stage_artwork_url: optionalText,
  })
  .transform((w) => ({
    ...toShowSummary(w),
    id: w.id,
    description: w.description,
    realtimeChannel: w.realtime_channel,
    stageArtworkUrl: w.stage_artwork_url,
  }));
export type AwardShow = z.output<typeof showSchema>;

export const awardShowDocumentSchema = z.object({
  show: showSchema,
  sections: sectionsSchema,
  categories: z.array(categorySchema),
  sponsors: sponsorsSchema,
});
export type AwardShowDocument = z.output<typeof awardShowDocumentSchema>;

// ─── Viewer (`/me`) ─────────────────────────────────────────────────────────

export const awardViewerSchema = z
  .object({
    can_vote: z.boolean().catch(false),
    reason: optionalText,
    reason_message: optionalText,
    /** `{ "<categoryId>": nomineeId }` — `{}` when none. */
    votes: z.record(z.string(), z.number()).catch({}),
  })
  .transform((w) => ({ canVote: w.can_vote, reason: w.reason, reasonMessage: w.reason_message, votes: w.votes }));
export type AwardViewer = z.output<typeof awardViewerSchema>;

// ─── Vote ───────────────────────────────────────────────────────────────────

export const awardVoteSchema = z
  .object({ category_id: z.number(), nominee_id: z.number() })
  .transform((w) => ({ categoryId: w.category_id, nomineeId: w.nominee_id }));
export type AwardVote = z.output<typeof awardVoteSchema>;

/** Vote rejection body — `{ message, type, reason?, data? }` (AwardController::vote). */
export const awardVoteFailureSchema = z.object({
  message: z.string().optional(),
  type: z.string(),
  data: awardVoteSchema.optional().catch(undefined),
});

export type AwardVoteBody = { slug: string; categoryId: number; nomineeId: number };
