import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';

import { APP_PATHS } from '@/shared/config/paths';

import type { FollowListKind } from './lib/followList';
import { profilePathSegment } from './lib/resolveHandle';

export const profileRoutes = {
  you: () => APP_PATHS.you,
  edit: () => APP_PATHS.profile,
  /** Prefer nickname when present so share links use `/users/:nickname`. */
  user: (user: number | { id: number; nickname?: string | null }) => {
    const segment = typeof user === 'number' ? String(user) : profilePathSegment(user);
    return `${APP_PATHS.user}/${encodeURIComponent(segment)}`;
  },
  followers: (user: number | { id: number; nickname?: string | null }) => `${profileRoutes.user(user)}/followers`,
  following: (user: number | { id: number; nickname?: string | null }) => `${profileRoutes.user(user)}/following`,
  followList: (user: number | { id: number; nickname?: string | null }, kind: FollowListKind) =>
    kind === 'followers' ? profileRoutes.followers(user) : profileRoutes.following(user),
};

const YouPage = lazy(() => import('./pages/YouPage'));
const EditProfilePage = lazy(() => import('./pages/EditProfilePage'));
const PublicProfilePage = lazy(() => import('./pages/PublicProfilePage'));
const FollowListPage = lazy(() => import('./pages/FollowListPage'));

export const profileRouteObjects: RouteObject[] = [
  { path: APP_PATHS.you, Component: YouPage },
  { path: APP_PATHS.profile, Component: EditProfilePage },
  { path: `${APP_PATHS.user}/:handle/followers`, Component: FollowListPage },
  { path: `${APP_PATHS.user}/:handle/following`, Component: FollowListPage },
  { path: `${APP_PATHS.user}/:handle`, Component: PublicProfilePage },
];
