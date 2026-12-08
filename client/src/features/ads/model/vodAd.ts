import { z } from 'zod';

import { type AdSurface, type PostSponsorship, sponsorshipWireSchema, toSponsorship } from './schemas';

const vodCreativeWireSchema = z
  .object({
    id: z.number(),
    post_id: z.number().nullable().optional(),
    type: z.string().nullable().optional(),
    body: z.string().nullable().optional(),
    cover_url: z.string().nullable().optional(),
    media: z
      .array(
        z.object({
          id: z.number().optional(),
          kind: z.string().nullable().optional(),
          url: z.string().nullable().optional(),
          width: z.number().nullable().optional(),
          height: z.number().nullable().optional(),
          sort_order: z.number().nullable().optional(),
        })
      )
      .optional(),
    playback: z
      .object({
        type: z.string().nullable().optional(),
        url: z.string().nullable().optional(),
        poster_url: z.string().nullable().optional(),
        hls_url: z.string().nullable().optional(),
        is_processed: z.boolean().optional(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

export const vodAdSlotWireSchema = z
  .object({
    surface: z.string(),
    campaign_id: z.number().nullable().optional(),
    creative_id: z.number().nullable().optional(),
    post_id: z.number().nullable().optional(),
    sponsorship: sponsorshipWireSchema,
    creative: vodCreativeWireSchema.nullable().optional(),
  })
  .passthrough();

const vodMidrollPolicyWireSchema = z
  .object({
    interval_sec: z.number(),
    min_duration_sec: z.number(),
    tail_buffer_sec: z.number(),
    max_cues: z.number(),
    min_first_cue_sec: z.number().optional(),
    min_gap_sec: z.number().optional(),
  })
  .passthrough();

export const vodAdBundleWireSchema = z
  .object({
    preroll: vodAdSlotWireSchema.nullable().optional(),
    overlay: vodAdSlotWireSchema.nullable().optional(),
    midroll: vodAdSlotWireSchema.nullable().optional(),
    midroll_cues_sec: z.array(z.number()).optional(),
    /** true when content left cues null (defaults); false when [] (off) or custom list. */
    midroll_cues_auto: z.boolean().optional(),
    /** Present when midroll_cues_auto — Ads system settings for client duration fallback. */
    midroll_policy: vodMidrollPolicyWireSchema.nullable().optional(),
  })
  .nullable()
  .optional();

export type VodAdCreative = {
  id: number;
  type: string;
  body: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  hlsUrl: string | null;
  posterUrl: string | null;
};

export type VodAdSlot = {
  surface: AdSurface;
  sponsorship: PostSponsorship;
  creative: VodAdCreative | null;
  brandName: string | null;
  brandLogoUrl: string | null;
};

export type VodMidrollPolicy = {
  intervalSec: number;
  minDurationSec: number;
  tailBufferSec: number;
  maxCues: number;
};

export type VodAdBundle = {
  preroll: VodAdSlot | null;
  overlay: VodAdSlot | null;
  midroll: VodAdSlot | null;
  midrollCuesSec: number[];
  /** Allow client duration fallback when server had no duration_seconds. */
  midrollCuesAuto: boolean;
  /** From Ads system settings when midrollCuesAuto; used for player-duration fallback. */
  midrollPolicy: VodMidrollPolicy | null;
};

const VOD_SURFACES = new Set<AdSurface>([
  'highlight_preroll',
  'highlight_overlay',
  'highlight_midroll',
  'entertainment_preroll',
  'entertainment_overlay',
  'entertainment_midroll',
]);

/** Seeded AdsSettings defaults — used only when embed omits midroll_policy. */
export const VOD_MIDROLL_DEFAULT_POLICY: VodMidrollPolicy = {
  intervalSec: 480,
  minDurationSec: 480,
  tailBufferSec: 60,
  maxCues: 3,
};

export const VOD_MIDROLL_DEFAULT_INTERVAL_SEC = VOD_MIDROLL_DEFAULT_POLICY.intervalSec;
export const VOD_MIDROLL_DEFAULT_MIN_DURATION_SEC = VOD_MIDROLL_DEFAULT_POLICY.minDurationSec;
export const VOD_MIDROLL_DEFAULT_TAIL_BUFFER_SEC = VOD_MIDROLL_DEFAULT_POLICY.tailBufferSec;
export const VOD_MIDROLL_DEFAULT_MAX_CUES = VOD_MIDROLL_DEFAULT_POLICY.maxCues;

/** Mirror server mid-roll schedule when duration is learned from the player. */
export function defaultVodMidrollCuesSec(
  durationSeconds: number,
  policy: VodMidrollPolicy = VOD_MIDROLL_DEFAULT_POLICY
): number[] {
  const intervalSec = Math.max(60, policy.intervalSec);
  const minDurationSec = Math.max(60, policy.minDurationSec);
  const tailBufferSec = Math.max(0, policy.tailBufferSec);
  const maxCues = Math.max(1, policy.maxCues);
  if (!Number.isFinite(durationSeconds) || durationSeconds < minDurationSec) {
    return [];
  }
  const cues: number[] = [];
  let cue = intervalSec;
  const lastAllowed = durationSeconds - tailBufferSec;
  while (cue <= lastAllowed && cues.length < maxCues) {
    cues.push(cue);
    cue += intervalSec;
  }
  return cues;
}

/**
 * Seek-past safe: mark every due cue as fired, return one cue to show.
 * Returns null when nothing is due.
 */
export function claimNextMidrollCue(
  cues: number[],
  fired: Set<number>,
  currentTimeSec: number,
  epsilonSec = 0.25
): number | null {
  const due = cues.filter((cue) => !fired.has(cue) && currentTimeSec + epsilonSec >= cue);
  if (due.length === 0) return null;
  for (const cue of due) fired.add(cue);
  return due[0] ?? null;
}

function firstImageUrl(wire: z.infer<typeof vodCreativeWireSchema> | null | undefined): string | null {
  if (!wire) return null;
  const fromMedia = wire.media?.find((m) => m.kind === 'image' && m.url?.trim())?.url?.trim();
  if (fromMedia) return fromMedia;
  return wire.cover_url?.trim() || wire.playback?.poster_url?.trim() || null;
}

function toCreative(wire: z.infer<typeof vodCreativeWireSchema> | null | undefined): VodAdCreative | null {
  if (!wire) return null;
  return {
    id: wire.id,
    type: wire.type?.trim() || 'image',
    body: wire.body?.trim() || null,
    imageUrl: firstImageUrl(wire),
    videoUrl: wire.playback?.url?.trim() || null,
    hlsUrl: wire.playback?.hls_url?.trim() || null,
    posterUrl: wire.playback?.poster_url?.trim() || wire.cover_url?.trim() || null,
  };
}

function toSlot(wire: z.infer<typeof vodAdSlotWireSchema> | null | undefined): VodAdSlot | null {
  if (!wire) return null;
  const surface = wire.surface as AdSurface;
  if (!VOD_SURFACES.has(surface)) return null;
  const sponsorship = toSponsorship(wire.sponsorship ?? null);
  if (!sponsorship) return null;
  const creative = toCreative(wire.creative);
  return {
    surface,
    sponsorship,
    creative,
    brandName: sponsorship.brand?.name ?? null,
    brandLogoUrl: sponsorship.brand?.logoUrl ?? null,
  };
}

function toMidrollPolicy(wire: z.infer<typeof vodMidrollPolicyWireSchema> | null | undefined): VodMidrollPolicy | null {
  if (!wire) return null;
  const intervalSec = Math.round(wire.interval_sec);
  const minDurationSec = Math.round(wire.min_duration_sec);
  const tailBufferSec = Math.round(wire.tail_buffer_sec);
  const maxCues = Math.round(wire.max_cues);
  if (![intervalSec, minDurationSec, maxCues].every((n) => Number.isFinite(n) && n > 0)) {
    return null;
  }
  if (!Number.isFinite(tailBufferSec) || tailBufferSec < 0) return null;
  return { intervalSec, minDurationSec, tailBufferSec, maxCues };
}

export function parseVodAdBundle(raw: unknown): VodAdBundle | null {
  const parsed = vodAdBundleWireSchema.safeParse(raw);
  if (!parsed.success || !parsed.data) return null;
  const preroll = toSlot(parsed.data.preroll);
  const overlay = toSlot(parsed.data.overlay);
  const midroll = toSlot(parsed.data.midroll);
  const midrollCuesSec = (parsed.data.midroll_cues_sec ?? [])
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => Math.round(n));
  const midrollCuesAuto = parsed.data.midroll_cues_auto === true;
  const midrollPolicy = midrollCuesAuto ? toMidrollPolicy(parsed.data.midroll_policy) : null;
  if (!preroll && !overlay && !midroll) return null;
  return { preroll, overlay, midroll, midrollCuesSec, midrollCuesAuto, midrollPolicy };
}

export function resolveVodBreakPlayback(creative: VodAdCreative | null): {
  url: string;
  mode: 'hls' | 'progressive';
} | null {
  if (!creative) return null;
  const hls = creative.hlsUrl?.trim() || null;
  if (hls) return { url: hls, mode: 'hls' };
  const progressive = creative.videoUrl?.trim() || null;
  if (progressive) return { url: progressive, mode: 'progressive' };
  return null;
}

const PREROLL_COOLDOWN_MS = 3 * 60_000;
const COOLDOWN_KEY = 'tapeya.vod.preroll.cooldownUntil';

export function isVodPrerollOnCooldown(now = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(COOLDOWN_KEY);
    const until = raw ? Number(raw) : 0;
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function markVodPrerollShown(now = Date.now()): void {
  try {
    window.localStorage.setItem(COOLDOWN_KEY, String(now + PREROLL_COOLDOWN_MS));
  } catch {
    /* ignore */
  }
}

export const VOD_PREROLL_SKIP_AFTER_MS = 5_000;
/** Safety cap for video pre-rolls that never fire `ended`. */
export const VOD_PREROLL_MAX_HOLD_MS = 45_000;
/** Image / still pre-rolls auto-continue after a short hold (no natural end). */
export const VOD_PREROLL_IMAGE_HOLD_MS = 7_000;

export type VodPrerollFinishReason = 'complete' | 'skip' | 'hold' | 'error';
