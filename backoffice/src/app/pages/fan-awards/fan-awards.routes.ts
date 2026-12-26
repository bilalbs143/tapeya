import { Routes } from '@angular/router';

import { canLeaveGuard } from './award-shows/can-leave';

/** Lazy-loaded routes for Fan Awards. */
export const FanAwardsRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'shows' },
  {
    path: 'shows',
    loadComponent: () => import('./award-shows/award-shows-list.component').then((m) => m.AwardShowsListComponent),
    data: {
      title: 'Award Shows',
      icon: 'solar:cup-star-line-duotone',
      hideBreadcrumb: true,
      urls: [{ title: 'Dashboard', url: '/dashboard' }, { title: 'Fan Awards' }, { title: 'Shows' }],
    },
  },
  {
    path: 'shows/:showId/duplicate',
    loadComponent: () =>
      import('./award-shows/duplicate-show/duplicate-show-shell.component').then((m) => m.DuplicateShowShellComponent),
    canDeactivate: [canLeaveGuard],
    data: {
      title: 'Duplicate Show',
      icon: 'solar:cup-star-line-duotone',
      hideBreadcrumb: true,
      urls: [
        { title: 'Dashboard', url: '/dashboard' },
        { title: 'Fan Awards' },
        { title: 'Shows', url: '/fan-awards/shows' },
        { title: 'Duplicate' },
      ],
    },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'details' },
      {
        path: 'details',
        loadComponent: () =>
          import('./award-shows/duplicate-show/duplicate-details-tab.component').then((m) => m.DuplicateDetailsTabComponent),
        data: { title: 'Details' },
      },
      {
        path: 'categories',
        loadComponent: () =>
          import('./award-shows/duplicate-show/duplicate-categories-tab.component').then(
            (m) => m.DuplicateCategoriesTabComponent
          ),
        data: { title: 'Categories & Nominees' },
      },
      {
        path: 'sponsors',
        loadComponent: () =>
          import('./award-shows/duplicate-show/duplicate-sponsors-tab.component').then((m) => m.DuplicateSponsorsTabComponent),
        data: { title: 'Sponsors' },
      },
    ],
  },
  {
    path: 'shows/:showId',
    loadComponent: () =>
      import('./award-shows/show-detail/award-show-detail-shell.component').then((m) => m.AwardShowDetailShellComponent),
    data: {
      title: 'Award Show',
      icon: 'solar:cup-star-line-duotone',
      hideBreadcrumb: true,
      urls: [
        { title: 'Dashboard', url: '/dashboard' },
        { title: 'Fan Awards' },
        { title: 'Shows', url: '/fan-awards/shows' },
        { title: 'Detail' },
      ],
    },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      {
        path: 'overview',
        loadComponent: () =>
          import('./award-shows/show-detail/award-show-overview-tab.component').then((m) => m.AwardShowOverviewTabComponent),
        canDeactivate: [canLeaveGuard],
        data: { title: 'Overview' },
      },
      {
        path: 'categories',
        loadComponent: () =>
          import('./award-shows/show-detail/award-show-categories-tab.component').then((m) => m.AwardShowCategoriesTabComponent),
        data: { title: 'Categories & Nominees' },
      },
      {
        path: 'sponsors',
        loadComponent: () =>
          import('./award-shows/show-detail/award-show-sponsors-tab.component').then((m) => m.AwardShowSponsorsTabComponent),
        data: { title: 'Sponsors' },
      },
      {
        path: 'results',
        loadComponent: () =>
          import('./award-shows/show-detail/award-show-results-tab.component').then((m) => m.AwardShowResultsTabComponent),
        data: { title: 'Results' },
      },
      {
        path: 'ceremony',
        loadComponent: () =>
          import('./award-shows/show-detail/award-show-ceremony-tab.component').then((m) => m.AwardShowCeremonyTabComponent),
        data: { title: 'Ceremony' },
      },
    ],
  },
];
