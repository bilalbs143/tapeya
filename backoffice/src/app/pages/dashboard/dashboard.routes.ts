import { Routes } from '@angular/router';

import { broadcastStaffDashboardCanMatch } from 'src/app/guards/broadcast-staff-dashboard.match';

/**
 * `/dashboard`:
 * - Broadcast staff (non-admin) → broadcaster ops dashboard
 * - Admins → Main platform home
 *
 * `/dashboard/analytics` → Traffic + ops quotas (admin; scope-guard blocks broadcast staff)
 * `/dashboard/cricket` → Cricket operations (admin; scope-guard blocks broadcast staff)
 *
 * eCommerce home stays at `/ecommerce`.
 */
export const dashboardRoutes: Routes = [
  {
    path: '',
    canMatch: [broadcastStaffDashboardCanMatch],
    loadComponent: () =>
      import('./broadcaster-dashboard/broadcaster-dashboard.component').then((m) => m.BroadcasterDashboardComponent),
    data: {
      title: 'Dashboard',
      icon: 'solar:presentation-graph-line-duotone',
      hideBreadcrumb: true,
      urls: [{ title: 'Dashboard', url: '/dashboard' }],
    },
  },
  {
    path: '',
    loadComponent: () => import('./main-dashboard/main-dashboard.component').then((m) => m.MainDashboardComponent),
    data: {
      title: 'Dashboard',
      icon: 'solar:widget-line-duotone',
      hideBreadcrumb: true,
      urls: [{ title: 'Dashboard', url: '/dashboard' }],
    },
  },
  {
    path: 'analytics',
    loadComponent: () => import('./analytics-dashboard/analytics-dashboard.component').then((m) => m.AnalyticsDashboardComponent),
    data: {
      title: 'Analytics Dashboard',
      icon: 'solar:chart-line-duotone',
      hideBreadcrumb: true,
      urls: [{ title: 'Dashboard', url: '/dashboard' }, { title: 'Analytics Dashboard' }],
    },
  },
  {
    path: 'cricket',
    loadComponent: () => import('./cricket-dashboard/cricket-dashboard.component').then((m) => m.CricketDashboardComponent),
    data: {
      title: 'Cricket Dashboard',
      icon: 'solar:widget-line-duotone',
      hideBreadcrumb: true,
      urls: [{ title: 'Dashboard', url: '/dashboard' }, { title: 'Cricket Dashboard' }],
    },
  },
];
