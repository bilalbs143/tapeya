import { describe, expect, it } from 'vitest';

import { unwrapCursorPage } from '@/shared/api/unwrap';

import { formatDurationMs, formatRelativeAge, type PostWire, postWireSchema, toDomain } from '../model/schemas';

describe('toDomain', () => {
  it('accepts a deleted-creator JSON null without blanking the feed page', () => {
    const wire: PostWire = {
      id: 4732,
      type: 'video',
      body: '#FMC',
      counts: { likes: 7, comments: 0, shares: 0, reposts: 0 },
      viewer: { liked: false, saved: false },
      creator: null,
      published_at: '2026-12-02T16:55:52+00:00',
    };

    expect(postWireSchema.parse(wire).creator).toBeNull();
    expect(toDomain(wire).author).toMatchObject({ id: 0, name: 'Unknown' });

    const page = unwrapCursorPage(
      postWireSchema,
      toDomain
    )({
      type: 'SUCCESS',
      data: {
        items: [wire],
        next_cursor: null,
        prev_cursor: null,
        has_more: false,
        per_page: 1,
      },
    });
    expect(page.items).toHaveLength(1);
  });

  it('maps image wire type to photos kind and flattens media urls', () => {
    const wire: PostWire = {
      id: 9,
      type: 'image',
      body: 'Six!',
      caption: 'Six!',
      background_id: null,
      visibility: 'public',
      media: [
        { id: 1, kind: 'image', url: 'https://cdn.example/a.jpg' },
        { id: 2, kind: 'image', url: null },
      ],
      counts: { likes: 3, comments: 1, shares: 0, reposts: 0 },
      viewer: { liked: true, saved: false, following_creator: true },
      creator: {
        id: 4,
        name: 'Bilal',
        nickname: 'bilal',
        avatar_url: null,
      },
      published_at: '2026-09-01T12:00:00+00:00',
    };

    const post = toDomain(wire);
    expect(post.kind).toBe('photos');
    expect(post.photos).toEqual([{ url: 'https://cdn.example/a.jpg', width: null, height: null }]);
    expect(post.liked).toBe(true);
    expect(post.author).toMatchObject({
      id: 4,
      name: 'Bilal',
      handle: 'bilal',
      following: true,
    });
    expect(post.background).toBeNull();
    expect(post.isSponsored).toBe(false);
    expect(post.sponsorship).toBeNull();
    expect(post.brand).toBeNull();
    expect(post.distribution).toBe('organic');
  });

  it('maps the top-level brand on an ad post opened outside an ad slot', () => {
    const wire: PostWire = {
      id: 100,
      type: 'text',
      body: 'Kit drop',
      distribution: 'sponsored_only',
      sponsorship: null,
      brand: {
        name: 'TM Sports',
        logo_url: 'https://cdn.example/tm.png',
        partner_id: 9,
        title: 'Kit Drop',
        disclosure_label: 'Sponsored',
        cta: { label: 'Shop', url: 'https://example.com/kit', type: 'url' },
      },
      counts: { likes: 0, comments: 0, shares: 0, reposts: 0 },
      viewer: { liked: false, saved: false },
      creator: { id: 8, name: 'Faisal', nickname: 'faisal', avatar_url: null },
    };

    const post = toDomain(wire);
    expect(post.sponsorship).toBeNull();
    expect(post.isSponsored).toBe(true);
    expect(post.brand).toEqual({
      name: 'TM Sports',
      logoUrl: 'https://cdn.example/tm.png',
      partnerId: 9,
      title: 'Kit Drop',
      disclosureLabel: 'Sponsored',
      cta: { label: 'Shop', url: 'https://example.com/kit', type: 'url' },
    });
  });

  it('maps sponsorship envelope for injected ads', () => {
    const wire: PostWire = {
      id: 99,
      type: 'image',
      body: 'Taste the feeling',
      distribution: 'sponsored_only',
      sponsorship: {
        is_sponsored: true,
        campaign_id: 3,
        creative_id: 7,
        disclosure_label: 'Sponsored',
        cta: { label: 'Learn More', url: 'https://brand.example', type: 'url' },
        brand: { name: 'Brand', logo_url: null, partner_id: 1 },
      },
      media: [{ id: 1, kind: 'image', url: 'https://cdn.example/ad.jpg' }],
      counts: { likes: 0, comments: 0, shares: 0, reposts: 0 },
      viewer: { liked: false, saved: false },
      creator: { id: 8, name: 'Brand', nickname: 'brand', avatar_url: null, is_official: true },
    };

    const post = toDomain(wire);
    expect(post.isSponsored).toBe(true);
    expect(post.distribution).toBe('sponsored_only');
    expect(post.sponsorship).toMatchObject({
      campaignId: 3,
      creativeId: 7,
      disclosureLabel: 'Sponsored',
      title: 'Brand',
      cta: { label: 'Learn More', url: 'https://brand.example', type: 'url' },
      brand: {
        name: 'Brand',
        logoUrl: null,
        partnerId: 1,
        title: null,
        disclosureLabel: null,
        cta: null,
      },
    });
    expect(post.brand).toEqual({
      name: 'Brand',
      logoUrl: null,
      partnerId: 1,
      title: null,
      disclosureLabel: null,
      cta: null,
    });
  });

  it('keeps API background_id and maps image type alias', () => {
    const wire: PostWire = {
      id: 1,
      type: 'text',
      body: 'Hello',
      background_id: 'pitch',
      counts: { likes: 0, comments: 0, shares: 0, reposts: 0 },
      viewer: { liked: false, saved: false },
      creator: { id: 1, name: 'A', nickname: 'a', avatar_url: null },
    };
    expect(toDomain(wire).background).toBe('pitch');
    expect(toDomain(wire).kind).toBe('text');
    expect(toDomain({ ...wire, background_id: 'gold' }).background).toBe('gold');
    expect(toDomain({ ...wire, background_id: 'unknown' }).background).toBeNull();
  });

  it('unwraps nested repost_of into original + reposter', () => {
    const wire: PostWire = {
      id: 20,
      type: 'repost',
      body: null,
      counts: { likes: 0, comments: 0, shares: 0, reposts: 1 },
      viewer: { liked: false, saved: false },
      creator: { id: 2, name: 'Reposter', nickname: 'rep', avatar_url: null },
      repost_of: {
        id: 5,
        type: 'text',
        body: 'Original thought',
        background_id: 'pitch',
        counts: { likes: 1, comments: 0, shares: 0, reposts: 0 },
        viewer: { liked: false, saved: false },
        creator: { id: 9, name: 'Original', nickname: 'orig', avatar_url: null },
        published_at: '2026-08-01T00:00:00+00:00',
      },
    };

    const post = toDomain(wire);
    expect(post.kind).toBe('repost');
    expect(post.reposter).toEqual({ name: 'Reposter' });
    expect(post.original).toMatchObject({
      id: 5,
      unavailable: false,
      kind: 'text',
      body: 'Original thought',
      background: 'pitch',
      author: { handle: 'orig', name: 'Original' },
    });
  });

  it('maps redacted repost_of to unavailable original', () => {
    const wire: PostWire = {
      id: 21,
      type: 'repost',
      body: 'Quoted',
      counts: { likes: 0, comments: 0, shares: 0, reposts: 1 },
      viewer: { liked: false, saved: false },
      creator: { id: 2, name: 'Reposter', nickname: 'rep', avatar_url: null },
      repost_of: {
        id: 8,
        type: 'video',
        unavailable: true,
        body: null,
        caption: null,
        media: null,
        playback: null,
        creator: null,
      },
    };

    const post = toDomain(wire);
    expect(post.reposter).toEqual({ name: 'Reposter' });
    expect(post.body).toBe('Quoted');
    expect(post.original).toEqual({
      id: 8,
      unavailable: true,
      kind: 'text',
      author: null,
      age: '',
      body: null,
      background: null,
      photos: [],
      poster: null,
    });
  });

  it('maps image/video nest media onto original', () => {
    const imageWire: PostWire = {
      id: 22,
      type: 'repost',
      body: null,
      counts: { likes: 0, comments: 0, shares: 0, reposts: 1 },
      viewer: { liked: false, saved: false },
      creator: { id: 2, name: 'Reposter', nickname: 'rep', avatar_url: null },
      repost_of: {
        id: 9,
        type: 'image',
        body: 'Shot',
        media: [{ id: 1, kind: 'image', url: 'https://cdn.example/a.jpg', width: 800, height: 600 }],
        counts: { likes: 0, comments: 0, shares: 0, reposts: 0 },
        viewer: { liked: false, saved: false },
        creator: { id: 3, name: 'Photog', nickname: 'pic', avatar_url: null },
      },
    };
    expect(toDomain(imageWire).original).toMatchObject({
      kind: 'photos',
      photos: [{ url: 'https://cdn.example/a.jpg', width: 800, height: 600 }],
    });

    const videoWire: PostWire = {
      ...imageWire,
      id: 23,
      repost_of: {
        id: 10,
        type: 'video',
        body: null,
        cover_url: 'https://cdn.example/poster.jpg',
        playback: { poster_url: 'https://cdn.example/poster.jpg' },
        counts: { likes: 0, comments: 0, shares: 0, reposts: 0 },
        viewer: { liked: false, saved: false },
        creator: { id: 4, name: 'Clip', nickname: 'clip', avatar_url: null },
      },
    };
    expect(toDomain(videoWire).original).toMatchObject({
      kind: 'video',
      poster: 'https://cdn.example/poster.jpg',
      photos: [],
    });
  });
});

describe('formatters', () => {
  it('formats duration ms as m:ss', () => {
    expect(formatDurationMs(65000)).toBe('1:05');
    expect(formatDurationMs(null)).toBeNull();
  });

  it('formats relative ages without throwing on bad input', () => {
    expect(formatRelativeAge(null)).toBe('');
    expect(formatRelativeAge('not-a-date')).toBe('');
  });

  it('formats friendly relative ages', () => {
    const now = Date.parse('2026-11-01T12:00:00.000Z');
    expect(formatRelativeAge('2026-11-01T11:59:30.000Z', now)).toBe('Just now');
    expect(formatRelativeAge('2026-11-01T11:59:10.000Z', now)).toBe('Just now');
    expect(formatRelativeAge('2026-11-01T11:59:00.000Z', now)).toBe('1 minute ago');
    expect(formatRelativeAge('2026-11-01T11:45:00.000Z', now)).toBe('15 minutes ago');
    expect(formatRelativeAge('2026-11-01T11:00:00.000Z', now)).toBe('1 hour ago');
    expect(formatRelativeAge('2026-11-01T10:00:00.000Z', now)).toBe('2 hours ago');
    expect(formatRelativeAge('2026-10-31T12:00:00.000Z', now)).toBe('Yesterday');
    expect(formatRelativeAge('2026-10-29T12:00:00.000Z', now)).toBe('3 days ago');
    expect(formatRelativeAge('2026-10-18T12:00:00.000Z', now)).toBe('2 weeks ago');
    expect(formatRelativeAge('2025-03-15T12:00:00.000Z', now)).toMatch(/Mar 15/);
  });
});
