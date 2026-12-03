import { matchRoutes } from '@/features/matches';

import type { TournamentFixture } from '../model/matchSchemas';

export type FixtureActionKind = 'start' | 'resume' | 'view';

export type FixtureAction = { kind: FixtureActionKind; label: string; to: string };

/** Statuses the organizer can still edit or remove (server: pre-toss only). */
export function fixtureEditable(fixture: Pick<TournamentFixture, 'apiStatus'>): boolean {
  return fixture.apiStatus === 'scheduled';
}

function fixtureActionKind(apiStatus: string): FixtureActionKind {
  if (apiStatus === 'scheduled') return 'start';
  if (
    apiStatus === 'toss_done' ||
    apiStatus === 'in_progress' ||
    apiStatus === 'live' ||
    apiStatus === 'innings_break'
  ) {
    return 'resume';
  }
  return 'view';
}

/** The one primary move on an organizer fixture row. */
export function fixtureAction(fixture: Pick<TournamentFixture, 'id' | 'apiStatus'>): FixtureAction {
  const kind = fixtureActionKind(fixture.apiStatus);
  if (kind === 'start') return { kind, label: 'Start', to: matchRoutes.toss(fixture.id) };
  if (kind === 'resume') return { kind, label: 'Resume', to: matchRoutes.score(fixture.id) };
  return { kind, label: 'View', to: matchRoutes.card(fixture.id) };
}

export type FixtureDay<T> = { key: string; label: string; items: T[] };

/** Group fixtures by `match_date` (API order is already date, time). */
export function groupFixturesByDay<T extends Pick<TournamentFixture, 'matchDate'>>(fixtures: T[]): FixtureDay<T>[] {
  const map = new Map<string, FixtureDay<T>>();
  for (const fx of fixtures) {
    const key = fx.matchDate ?? 'tba';
    const label = fx.matchDate
      ? new Date(`${fx.matchDate}T12:00:00`).toLocaleDateString(undefined, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })
      : 'Schedule TBA';
    const bucket = map.get(key) ?? { key, label, items: [] };
    bucket.items.push(fx);
    map.set(key, bucket);
  }
  return [...map.values()];
}
