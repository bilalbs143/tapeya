import type { AdCreative } from 'src/app/services/ad/ad-creative.service';
import type { LiveAdTakeMode } from 'src/app/services/ad/live-ad-take.service';

export const LIVE_AD_TAKE_MODE_LABELS: Record<LiveAdTakeMode, string> = {
  overlay: 'Overlay',
  break: 'Break / Mid-Roll',
};

/** Image/banner → overlay; video → break. Falls back to the campaign's available live surface. */
export function preferredModeForCreative(creative: AdCreative): LiveAdTakeMode | null {
  const surfaces = creative.campaign?.surfaces ?? [];
  const want: LiveAdTakeMode = creative.post?.type === 'video' ? 'break' : 'overlay';
  if (want === 'overlay' && surfaces.includes('live_overlay')) return 'overlay';
  if (want === 'break' && surfaces.includes('live_break')) return 'break';
  if (surfaces.includes('live_overlay')) return 'overlay';
  if (surfaces.includes('live_break')) return 'break';
  return null;
}

export function creativeMediaLabel(creative: AdCreative): string {
  return creative.post?.type === 'video' ? 'Video' : 'Image';
}

export function creativePreviewHeading(creative: AdCreative | null | undefined): string | null {
  if (!creative) return null;
  return `${creative.name} · ${creativeMediaLabel(creative)}`;
}

export function liveAdTakeModeLabel(mode: string | null | undefined, empty = '—'): string {
  if (mode === 'overlay' || mode === 'break') return LIVE_AD_TAKE_MODE_LABELS[mode];
  return mode ?? empty;
}

export function liveTakeCreativeOptions(creatives: AdCreative[]): { label: string; value: number }[] {
  return creatives
    .filter((c) => preferredModeForCreative(c) != null)
    .map((c) => ({
      label: `${c.name} · ${creativeMediaLabel(c)} (#${c.id})`,
      value: c.id,
    }));
}
