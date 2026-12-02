import { describe, expect, it } from 'vitest';

import {
  followListEmptyDescription,
  followListEmptyTitle,
  followListSubtitle,
  followListTitle,
  parseFollowListKind,
} from './followList';

describe('followList copy', () => {
  it('titles and subtitles', () => {
    expect(followListTitle('followers')).toBe('Followers');
    expect(followListTitle('following')).toBe('Following');
    expect(followListSubtitle('followers', 'sara')).toBe('People who follow @sara');
    expect(followListSubtitle('following', '@sara')).toBe('People @sara follows');
  });

  it('empty copy differs for own vs public', () => {
    expect(followListEmptyTitle('followers')).toBe('No Followers Yet');
    expect(followListEmptyDescription('following', true)).toContain('Discover');
    expect(followListEmptyDescription('following', false)).toContain('isn’t following');
  });

  it('parses kind segment', () => {
    expect(parseFollowListKind('followers')).toBe('followers');
    expect(parseFollowListKind('following')).toBe('following');
    expect(parseFollowListKind('other')).toBeNull();
  });
});
