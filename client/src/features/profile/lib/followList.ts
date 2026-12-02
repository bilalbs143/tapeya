export type FollowListKind = 'followers' | 'following';

export function followListTitle(kind: FollowListKind): string {
  return kind === 'followers' ? 'Followers' : 'Following';
}

export function followListSubtitle(kind: FollowListKind, handle: string): string {
  const tag = handle.startsWith('@') ? handle : `@${handle}`;
  return kind === 'followers' ? `People who follow ${tag}` : `People ${tag} follows`;
}

export function followListEmptyTitle(kind: FollowListKind): string {
  return kind === 'followers' ? 'No Followers Yet' : 'Not Following Anyone';
}

export function followListEmptyDescription(kind: FollowListKind, isOwn: boolean): string {
  if (kind === 'followers') {
    return isOwn ? 'When people follow you, they show up here.' : 'This player has no followers yet.';
  }
  return isOwn ? 'Find players to follow from Discover.' : 'This player isn’t following anyone yet.';
}

export function parseFollowListKind(segment: string | undefined): FollowListKind | null {
  if (segment === 'followers' || segment === 'following') return segment;
  return null;
}
