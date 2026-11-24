import type { AdSurface } from '../model/schemas';

type MetricKind = 'impression' | 'view' | 'click' | 'dismiss' | 'complete' | 'skip';

const tracked = new Set<string>();

function isLiveSurface(surface: AdSurface): boolean {
  return surface === 'live_overlay' || surface === 'live_break';
}

function key(surface: AdSurface, creativeId: number, kind: MetricKind, takeId?: number): string {
  const base = `${kind}:${surface}:${creativeId}`;
  // Live takes re-air the same creative — scope dedupe per take so reporting isn't undercounted.
  if (isLiveSurface(surface) && takeId != null) {
    return `${base}:${takeId}`;
  }
  return base;
}

export function hasTrackedAdMetric(
  surface: AdSurface,
  creativeId: number,
  kind: MetricKind,
  takeId?: number | undefined
): boolean {
  return tracked.has(key(surface, creativeId, kind, takeId));
}

export function markAdMetric(
  surface: AdSurface,
  creativeId: number,
  kind: MetricKind,
  takeId?: number | undefined
): void {
  tracked.add(key(surface, creativeId, kind, takeId));
}

export function resetAdMetricsSessionForTests(): void {
  tracked.clear();
}
