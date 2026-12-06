import { describe, expect, it } from 'vitest';

import type { Reel } from '../model/schemas';
import { patchReelDetail, patchReelInPage } from './reelsApi';

function reel(partial: Partial<Reel> & Pick<Reel, 'id'>): Reel {
  return {
    caption: '',
    status: 'ready',
    durationMs: null,
    posterUrl: null,
    videoUrl: null,
    playback: { type: null, url: null, hlsUrl: null },
    likes: 0,
    comments: 0,
    views: 0,
    saves: 0,
    shares: 0,
    liked: false,
    saved: false,
    author: {
      id: 1,
      name: 'Player',
      nickname: null,
      handle: 'player',
      avatarUrl: null,
      following: false,
      isOfficial: false,
    },
    hashtags: [],
    match: null,
    distribution: 'organic',
    sponsorship: null,
    brand: null,
    isSponsored: false,
    ...partial,
  };
}

describe('patchReelInPage', () => {
  it('no-ops when draft or items are missing', () => {
    expect(() => patchReelInPage(undefined, 1, (r) => r)).not.toThrow();
    expect(() => patchReelInPage(null, 1, (r) => r)).not.toThrow();
    expect(() => patchReelInPage({ items: undefined as unknown as Reel[] }, 1, (r) => r)).not.toThrow();
  });

  it('updates the matching reel in place', () => {
    const draft = { items: [reel({ id: 7, likes: 2, liked: false }), reel({ id: 8, likes: 0 })] };
    patchReelInPage(draft, 7, (r) => ({ ...r, liked: true, likes: r.likes + 1 }));
    expect(draft.items[0]).toMatchObject({ id: 7, liked: true, likes: 3 });
    expect(draft.items[1]).toMatchObject({ id: 8, likes: 0 });
  });
});

describe('patchReelDetail', () => {
  it('no-ops on missing draft', () => {
    expect(() => patchReelDetail(undefined, (r) => r)).not.toThrow();
  });

  it('updates the detail draft in place', () => {
    const draft = reel({ id: 3, liked: false, likes: 1 });
    patchReelDetail(draft, (r) => ({ ...r, liked: true, likes: 2 }));
    expect(draft).toMatchObject({ liked: true, likes: 2 });
  });
});
