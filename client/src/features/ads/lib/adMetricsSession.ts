import type { AdSurface } from '../model/schemas';

type MetricKind = 'impression' | 'view' | 'click' | 'dismiss' | 'complete' | 'skip' | 'first_frame';

const tracked = new Set<string>();

function isLiveSurface(surface: AdSurface): boolean {
  return surface === 'live_overlay' || surface === 'live_break';
}

function key(
  surface: AdSurface,
  creativeId: number,
  kind: MetricKind,
  takeId?: number,
  /** Distinct airing — live re-shows, VOD pre-roll remounts, mid-roll cues. */
  occurrence?: number
): string {
  let k = `${kind}:${surface}:${creativeId}`;
  // Live takes re-air the same creative — scope dedupe per take so reporting isn't undercounted.
  if (isLiveSurface(surface) && takeId != null) {
    k += `:${takeId}`;
  }
  if (occurrence != null) {
    k += `:o${occurrence}`;
  }
  return k;
}

export function hasTrackedAdMetric(
  surface: AdSurface,
  creativeId: number,
  kind: MetricKind,
  takeId?: number | undefined,
  occurrence?: number | undefined
): boolean {
  return tracked.has(key(surface, creativeId, kind, takeId, occurrence));
}

export function markAdMetric(
  surface: AdSurface,
  creativeId: number,
  kind: MetricKind,
  takeId?: number | undefined,
  occurrence?: number | undefined
): void {
  tracked.add(key(surface, creativeId, kind, takeId, occurrence));
}

export function resetAdMetricsSessionForTests(): void {
  tracked.clear();
}
