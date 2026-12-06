import type { AdSurface } from '../model/schemas';

type MetricKind = 'impression' | 'view' | 'click' | 'dismiss' | 'complete' | 'skip';

const tracked = new Set<string>();

function isLiveSurface(surface: AdSurface): boolean {
  return surface === 'live_overlay' || surface === 'live_break';
}

function key(
  surface: AdSurface,
  creativeId: number,
  kind: MetricKind,
  takeId?: number,
  /** Live overlay re-shows after dismiss — each airing needs its own impression/dismiss. */
  occurrence?: number
): string {
  const base = `${kind}:${surface}:${creativeId}`;
  // Live takes re-air the same creative — scope dedupe per take so reporting isn't undercounted.
  if (isLiveSurface(surface) && takeId != null) {
    return occurrence != null ? `${base}:${takeId}:${occurrence}` : `${base}:${takeId}`;
  }
  return base;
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
