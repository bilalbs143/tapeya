import { z } from 'zod';

export const adSurfaceSchema = z.enum([
  'home_feed',
  'reels_feed',
  'live_overlay',
  'live_break',
  'highlight_preroll',
  'highlight_overlay',
  'highlight_midroll',
  'entertainment_preroll',
  'entertainment_overlay',
  'entertainment_midroll',
]);
export type AdSurface = z.infer<typeof adSurfaceSchema>;

export const adEventTypeSchema = z.enum([
  'impression',
  'view',
  'click',
  'report',
  'skip',
  'complete',
  'dismiss',
  'first_frame',
]);
export type AdEventType = z.infer<typeof adEventTypeSchema>;

export const adCtaTypeSchema = z.enum(['url', 'deep_link', 'whatsapp']);
export type AdCtaType = z.infer<typeof adCtaTypeSchema>;

const adCtaWireSchema = z
  .object({
    label: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
    type: adCtaTypeSchema.optional(),
  })
  .nullable()
  .optional();

/** Public brand identity — inside `sponsorship` on ad slots, top-level `brand` on ad-post detail reads. */
export const sponsoredBrandWireSchema = z
  .object({
    name: z.string().nullable().optional(),
    logo_url: z.string().nullable().optional(),
    partner_id: z.number().nullable().optional(),
    /** Present on detail reads (outside an ad slot). */
    title: z.string().nullable().optional(),
    disclosure_label: z.string().nullable().optional(),
    cta: adCtaWireSchema,
  })
  .nullable()
  .optional();

export const sponsorshipWireSchema = z
  .object({
    is_sponsored: z.boolean(),
    campaign_id: z.number(),
    creative_id: z.number(),
    disclosure_label: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
    cta: z
      .object({
        label: z.string().nullable().optional(),
        url: z.string().nullable().optional(),
        type: adCtaTypeSchema.optional(),
      })
      .nullable()
      .optional(),
    brand: sponsoredBrandWireSchema,
  })
  .nullable()
  .optional();

export type SponsorshipWire = z.infer<typeof sponsorshipWireSchema>;

export type AdCta = {
  label: string;
  url: string;
  type: AdCtaType;
};

export type SponsoredBrand = {
  name: string;
  logoUrl: string | null;
  partnerId: number | null;
  /** Detail reads only — headline for the CTA bar. */
  title: string | null;
  /** Detail reads only — disclosure next to the brand name. */
  disclosureLabel: string | null;
  /** Detail reads only — CTA without campaign/creative ids (no ad metrics). */
  cta: AdCta | null;
};

export type PostSponsorship = {
  campaignId: number;
  creativeId: number;
  disclosureLabel: string;
  /** Creative headline, else brand name. */
  title: string | null;
  cta: AdCta | null;
  /** Public brand identity — prefer over post author in feed/reels. */
  brand: SponsoredBrand | null;
};

function toAdCta(wire: z.infer<typeof adCtaWireSchema>): AdCta | null {
  const rawLabel = wire?.label?.trim();
  const rawUrl = wire?.url?.trim();
  const rawType = wire?.type;
  const ctaType = rawType === 'whatsapp' || rawType === 'deep_link' || rawType === 'url' ? rawType : 'url';
  return rawUrl && rawLabel ? { label: rawLabel, url: rawUrl, type: ctaType } : null;
}

export type AdClientEvent = {
  client_event_id: string;
  type: AdEventType;
  creative_id: number;
  campaign_id: number;
  surface: AdSurface;
  platform: 'ios' | 'android' | 'web';
  occurred_at: string;
  watched_ms?: number | undefined;
  completion_rate?: number | undefined;
  take_id?: number | undefined;
  meta?: Record<string, unknown> | undefined;
};

export function toSponsorship(wire: SponsorshipWire): PostSponsorship | null {
  if (!wire || !wire.is_sponsored) return null;
  if (!Number.isFinite(wire.campaign_id) || !Number.isFinite(wire.creative_id)) return null;

  const brand = toSponsoredBrand(wire.brand);
  const title = wire.title?.trim() || brand?.name || null;

  return {
    campaignId: wire.campaign_id,
    creativeId: wire.creative_id,
    disclosureLabel: wire.disclosure_label?.trim() || 'Sponsored',
    title,
    cta: toAdCta(wire.cta),
    brand,
  };
}

export function toSponsoredBrand(wire: z.infer<typeof sponsoredBrandWireSchema>): SponsoredBrand | null {
  const name = wire?.name?.trim();
  if (!name) return null;
  return {
    name,
    logoUrl: wire?.logo_url?.trim() || null,
    partnerId: wire?.partner_id ?? null,
    title: wire?.title?.trim() || null,
    disclosureLabel: wire?.disclosure_label?.trim() || null,
    cta: toAdCta(wire?.cta),
  };
}

export const postDistributionSchema = z.enum(['organic', 'sponsored_only']);
export type PostDistribution = z.infer<typeof postDistributionSchema>;
