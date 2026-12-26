import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';

import { APP_PATHS } from '@/shared/config/paths';

/**
 * Show → category → nominee. Category and nominee links are path segments (not query strings) so they
 * survive the deep-link allowlist, which keeps only the path.
 */
export const awardsRoutes = {
  hub: () => APP_PATHS.awards,
  show: (slug: string) => `${APP_PATHS.awards}/${encodeURIComponent(slug)}`,
  category: (slug: string, categoryId: number) => `${awardsRoutes.show(slug)}/c/${categoryId}`,
  nominee: (slug: string, categoryId: number, nomineeId: number) =>
    `${awardsRoutes.category(slug, categoryId)}/n/${nomineeId}`,
};

const AwardsHubPage = lazy(() => import('./pages/AwardsHubPage'));
const AwardShowPage = lazy(() => import('./pages/AwardShowPage'));
const AwardCategoryPage = lazy(() => import('./pages/AwardCategoryPage'));

export const awardsRouteObjects: RouteObject[] = [
  { path: APP_PATHS.awards, Component: AwardsHubPage },
  { path: `${APP_PATHS.awards}/:slug`, Component: AwardShowPage },
  { path: `${APP_PATHS.awards}/:slug/c/:categoryId`, Component: AwardCategoryPage },
  { path: `${APP_PATHS.awards}/:slug/c/:categoryId/n/:nomineeId`, Component: AwardCategoryPage },
];
