import { z } from 'zod';

import { type PostSponsorship, sponsorshipWireSchema, toSponsorship } from '@/features/ads';

const liveAdTakeModeSchema = z.enum(['overlay', 'break']);
export type LiveAdTakeMode = z.infer<typeof liveAdTakeModeSchema>;

const liveAdTakeCreativeWireSchema = z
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

export const liveAdTakeWireSchema = z
  .object({
    id: z.number(),
    mode: liveAdTakeModeSchema,
    status: z.string().optional(),
    presentation: z.record(z.string(), z.unknown()).nullable().optional(),
    note: z.string().nullable().optional(),
    started_at: z.string().nullable().optional(),
    ended_at: z.string().nullable().optional(),
    campaign_id: z.number().nullable().optional(),
    creative_id: z.number().nullable().optional(),
    post_id: z.number().nullable().optional(),
    surface: z.enum(['live_overlay', 'live_break']).nullable().optional(),
    sponsorship: sponsorshipWireSchema,
    creative: liveAdTakeCreativeWireSchema.nullable().optional(),
  })
  .passthrough();

export type LiveAdTakeWire = z.infer<typeof liveAdTakeWireSchema>;

export type LiveAdTakeCreative = {
  id: number;
  postId: number | null;
  type: string;
  body: string | null;
  coverUrl: string | null;
  /** Best still for overlay chrome (first image media, else cover / poster). */
  imageUrl: string | null;
  /** Progressive MP4 when available (owner/encoding); usually null once HLS is ready. */
  videoUrl: string | null;
  hlsUrl: string | null;
  posterUrl: string | null;
};

/** Prefer HLS master; fall back to progressive original. */
export function resolveBreakPlayback(creative: LiveAdTakeCreative | null): {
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

export function isBreakSkippable(presentation: Record<string, unknown> | null): boolean {
  if (!presentation) return false;
  return presentation.skippable === true || presentation.allow_skip === true;
}

/** Client escape hatch when ops/socket never ends the take (image hold, failed video, missed ended). */
export const DEFAULT_BREAK_MAX_HOLD_MS = 90_000;

export function breakMaxHoldMs(presentation: Record<string, unknown> | null): number {
  if (!presentation) return DEFAULT_BREAK_MAX_HOLD_MS;
  const ms = Number(presentation.max_hold_ms);
  if (Number.isFinite(ms) && ms > 0) return Math.min(ms, 5 * 60_000);
  const seconds = Number(presentation.max_hold_seconds);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 5 * 60_000);
  return DEFAULT_BREAK_MAX_HOLD_MS;
}

export type LiveAdTake = {
  id: number;
  mode: LiveAdTakeMode;
  status: string;
  surface: 'live_overlay' | 'live_break';
  presentation: Record<string, unknown> | null;
  sponsorship: PostSponsorship;
  creative: LiveAdTakeCreative | null;
  brandLogoUrl: string | null;
  brandName: string | null;
};

function firstImageUrl(wire: z.infer<typeof liveAdTakeCreativeWireSchema> | null | undefined): string | null {
  if (!wire) return null;
  const fromMedia = wire.media?.find((m) => m.kind === 'image' && m.url?.trim())?.url?.trim();
  if (fromMedia) return fromMedia;
  return wire.cover_url?.trim() || wire.playback?.poster_url?.trim() || null;
}

export function toLiveAdTake(raw: unknown): LiveAdTake | null {
  const parsed = liveAdTakeWireSchema.safeParse(raw);
  if (!parsed.success) return null;

  const wire = parsed.data;
  const sponsorship = toSponsorship(wire.sponsorship ?? null);
  if (!sponsorship) return null;

  const creativeWire = wire.creative ?? null;
  const brand =
    typeof wire.sponsorship === 'object' && wire.sponsorship && wire.sponsorship.brand ? wire.sponsorship.brand : null;
  const brandLogoUrl = brand?.logo_url?.trim() || null;
  const brandName = brand?.name?.trim() || null;

  const surface = wire.surface ?? (wire.mode === 'break' ? ('live_break' as const) : ('live_overlay' as const));

  const playback = creativeWire?.playback ?? null;
  const hlsUrl = playback?.hls_url?.trim() || (playback?.type === 'hls' ? playback.url?.trim() || null : null);
  const videoUrl =
    playback?.type === 'original' || (playback?.url && playback.type !== 'hls') ? playback.url?.trim() || null : null;

  return {
    id: wire.id,
    mode: wire.mode,
    status: wire.status ?? 'live',
    surface,
    presentation: wire.presentation ?? null,
    sponsorship,
    creative: creativeWire
      ? {
          id: creativeWire.id,
          postId: creativeWire.post_id ?? null,
          type: creativeWire.type?.trim() || 'text',
          body: creativeWire.body?.trim() || null,
          coverUrl: creativeWire.cover_url?.trim() || null,
          imageUrl: firstImageUrl(creativeWire),
          videoUrl,
          hlsUrl,
          posterUrl: playback?.poster_url?.trim() || creativeWire.cover_url?.trim() || null,
        }
      : null,
    brandLogoUrl,
    brandName,
  };
}
