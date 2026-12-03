import { describe, expect, it } from 'vitest';

import { fixtureAction, fixtureEditable, groupFixturesByDay } from './fixtureActions';

describe('fixtureAction', () => {
  it('starts scheduled fixtures at the toss', () => {
    expect(fixtureAction({ id: 7, apiStatus: 'scheduled' })).toEqual({
      kind: 'start',
      label: 'Start',
      to: '/matches/7/toss',
    });
  });

  it('resumes tossed or live fixtures on the desk', () => {
    expect(fixtureAction({ id: 7, apiStatus: 'toss_done' }).to).toBe('/matches/7/score');
    expect(fixtureAction({ id: 7, apiStatus: 'in_progress' }).kind).toBe('resume');
  });

  it('opens the match card for finished fixtures', () => {
    expect(fixtureAction({ id: 7, apiStatus: 'completed' }).kind).toBe('view');
    expect(fixtureAction({ id: 7, apiStatus: 'cancelled' }).kind).toBe('view');
  });
});

describe('fixtureEditable', () => {
  it('only allows pre-toss edits', () => {
    expect(fixtureEditable({ apiStatus: 'scheduled' })).toBe(true);
    expect(fixtureEditable({ apiStatus: 'toss_done' })).toBe(false);
  });
});

describe('groupFixturesByDay', () => {
  it('buckets by date and keeps TBA last-in-order', () => {
    const days = groupFixturesByDay([{ matchDate: '2026-12-05' }, { matchDate: '2026-12-05' }, { matchDate: null }]);
    expect(days.map((d) => d.items.length)).toEqual([2, 1]);
    expect(days[1]?.label).toBe('Schedule TBA');
  });
});
