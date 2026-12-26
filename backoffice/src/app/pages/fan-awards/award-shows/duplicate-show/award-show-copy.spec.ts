import { TestBed } from '@angular/core/testing';

import type { AwardShowDetail } from 'src/app/services/award-show.service';

import {
  categoryProblem,
  copyLineUp,
  lineUpPayload,
  mergeNominees,
  moveByKey,
  newCategory,
  newSponsor,
  sponsorProblem,
} from './award-show-copy';
import { AwardShowCopyStore } from './award-show-copy.store';

const nominee = (user_id: number, extra: object = {}) => ({
  id: user_id * 10,
  user_id,
  display_name: `Player ${user_id}`,
  nickname: null,
  avatar_url: null,
  user_deleted: false,
  opted_out_at: null,
  ...extra,
});

const source = {
  categories: [
    {
      id: 1,
      title: 'Batter',
      description: null,
      decision_mode: 'fan_vote',
      stage_artwork_url: 'https://cdn/x.jpg',
      icon: 'custom',
      icon_svg: '<svg/>',
      color: '#a78bfa',
      nominees: [nominee(1), nominee(2, { opted_out_at: '2026-01-01' }), nominee(3, { user_deleted: true })],
    },
    { id: 2, title: 'Bowler', description: 'Best', decision_mode: 'curated', stage_artwork_url: null, nominees: [] },
  ],
  sponsors: [
    { id: 5, name: 'Wide', url: null, category_id: null, logo_url: null },
    { id: 6, name: 'Bowling', url: 'https://b.co', category_id: 2, logo_url: 'https://cdn/l.png' },
  ],
} as unknown as AwardShowDetail;

describe('award show copy', () => {
  it('brings everything over except opted-out and deleted players', () => {
    const { categories, sponsors } = copyLineUp(source);
    const payload = lineUpPayload(categories, sponsors);

    expect(payload.categories.map((c) => [c.source_id, c.title, c.user_ids, c.copy_stage_artwork])).toEqual([
      [1, 'Batter', [1], true],
      [2, 'Bowler', [], false],
    ]);
    expect(payload.categories[0]).toEqual(jasmine.objectContaining({ icon: 'custom', icon_svg: '<svg/>', color: '#a78bfa' }));
    expect(payload.sponsors.map((s) => [s.source_id, s.category_index, s.copy_logo])).toEqual([
      [5, null, false],
      [6, 1, true],
    ]);
  });

  it('points sponsors at the new position of their category, or the whole show once it is left out', () => {
    const { categories, sponsors } = copyLineUp(source);
    const added = { ...newCategory(), title: ' Catch ' };

    const moved = lineUpPayload([categories[1], added, categories[0]], sponsors);
    expect(moved.sponsors[1].category_index).toBe(0);
    expect(moved.categories[1]).toEqual(jasmine.objectContaining({ source_id: null, title: 'Catch', description: null }));

    expect(lineUpPayload([categories[0]], sponsors).sponsors[1].category_index).toBeNull();
  });

  it('copies an image only while it is kept', () => {
    const { categories } = copyLineUp(source);
    const file = new File(['x'], 'new.jpg');
    const replaced = { ...categories[0], artwork: { files: [file], existingUrls: [] } };
    expect(
      lineUpPayload([replaced, { ...categories[0], artwork: null }], []).categories.map((c) => c.copy_stage_artwork)
    ).toEqual([false, false]);
  });

  it('never nominates a player twice', () => {
    const [batter] = copyLineUp(source).categories;
    const other = { userId: 9, name: 'New', nickname: null, avatarUrl: null };
    expect(mergeNominees(batter.nominees, [batter.nominees[0], other]).map((n) => n.userId)).toEqual([1, 9]);
  });

  it('checks a sponsor name and link', () => {
    expect(sponsorProblem(newSponsor())).toBe('Name Is Required.');
    expect(sponsorProblem({ ...newSponsor(), name: 'A', url: 'a.com' })).toContain('http');
    expect(sponsorProblem({ ...newSponsor(), name: 'A', url: 'https://a.com' })).toBeNull();
  });

  it('moves past left-out rows and limits nominees', () => {
    const [a, b, c] = [newCategory(), { ...newCategory(), leftOut: true }, newCategory()];
    expect(moveByKey([a, b, c], a.key, 1)).toEqual([c, b, a]);
    expect(moveByKey([a, b, c], a.key, -1)).toEqual([a, b, c]);

    const nominees = Array.from({ length: 201 }, (_, i) => ({ userId: i, name: '', nickname: null, avatarUrl: null }));
    expect(categoryProblem({ ...a, title: 'A', nominees })).toContain('200');
  });
});

describe('AwardShowCopyStore', () => {
  let store: AwardShowCopyStore;

  beforeEach(() => {
    store = TestBed.configureTestingModule({ providers: [AwardShowCopyStore] }).inject(AwardShowCopyStore);
    store.load({ ...source, name: 'Awards', hub_priority: 0, ceremony_enabled: false });
  });

  it('restores left-out categories to their own place', () => {
    const [batter, bowler] = store.categories();
    store.leaveOutCategory(batter);
    store.leaveOutCategory(bowler);
    expect(store.payload().categories).toEqual([]);

    store.restoreCategory(store.leftOutCategories()[1]);
    store.restoreCategory(store.leftOutCategories()[0]);
    expect(store.categories().map((c) => c.title)).toEqual(['Batter', 'Bowler']);
  });

  it('marks the row the server rejected until it is edited', () => {
    store.setServerErrors({ 'categories.1.user_ids.0': ['Bowler: Gone.'], 'sponsors.0.name': ['Bad name.'], name: ['x'] });
    const [batter, bowler] = store.categories();
    expect([batter, bowler].map((c) => store.categoryIssue(c))).toEqual([null, 'Bowler: Gone.']);
    expect(store.sponsorIssue(store.sponsors()[0])).toBe('Bad name.');

    store.patchCategory(bowler.key, { nominees: [] });
    expect(store.categoryIssue(store.categories()[1])).toBeNull();
  });

  it('stops a blank name and a time without a date', () => {
    expect(store.firstProblem()).toBeNull();
    store.form.controls.voting_opens_at_time.setValue('10:00');
    expect(store.firstProblem()?.message).toContain('Pick a Date');
    store.form.patchValue({ voting_opens_at_time: '', name: '   ' });
    expect(store.firstProblem()?.tab).toBe('details');
  });
});
