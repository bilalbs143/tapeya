import type { AuthUser } from 'src/app/models/auth.models';

import { NavItem } from './nav-item.model';

/**
 * Section grouping (Overview / Operations / Workspace)
 * with the original Tapeya menu labels and routes.
 * Icons are Tabler names registered in `tabler-icons.pick.ts`.
 */
export const navItems: NavItem[] = [
  { navCap: 'Overview' },
  {
    displayName: 'Dashboard',
    iconName: 'home',
    route: '/dashboard',
  },
  {
    displayName: 'Analytics Dashboard',
    iconName: 'chart-area',
    route: '/dashboard/analytics',
  },
  {
    displayName: 'Cricket Dashboard',
    iconName: 'cricket',
    route: '/dashboard/cricket',
  },
  {
    displayName: 'eCommerce Dashboard',
    iconName: 'shopping-cart',
    route: '/ecommerce',
  },

  { navCap: 'Operations' },
  {
    displayName: 'Tournaments Management',
    iconName: 'calendar-event',
    children: [
      {
        displayName: 'Tournaments',
        route: '/tournaments-management/tournaments',
      },
      {
        displayName: 'Quick Matches',
        route: '/tournaments-management/quick-matches',
      },
      {
        displayName: 'Teams',
        route: '/tournaments-management/teams',
      },
      {
        displayName: 'Interest Campaigns',
        route: '/tournaments-management/interest-campaigns',
      },
    ],
  },
  {
    displayName: 'Fan Awards',
    iconName: 'trophy',
    route: '/fan-awards/shows',
    matchSubroutes: true,
  },
  {
    displayName: 'Content Management',
    iconName: 'photo',
    children: [
      {
        displayName: 'Hero Slider',
        route: '/content-management/hero-slider',
      },
      {
        displayName: 'Static Pages',
        route: '/content-management/static-pages',
      },
      {
        displayName: 'Highlights',
        route: '/content-management/highlights',
      },
      {
        displayName: 'Drama Serials',
        route: '/content-management/drama-serials',
      },
      {
        displayName: 'Posts',
        route: '/content-management/posts',
      },
      {
        displayName: 'Post Reports',
        route: '/content-management/post-reports',
      },
      {
        displayName: 'User Reports',
        route: '/content-management/user-reports',
      },
    ],
  },

  {
    displayName: 'Users Management',
    iconName: 'users-group',
    children: [
      {
        displayName: 'Users',
        route: '/users-management/users',
      },
      {
        displayName: 'Players Management',
        route: '/players-management/players',
      },
    ],
  },
  {
    displayName: 'Live Streams',
    iconName: 'live-view',
    children: [
      {
        displayName: 'Live Streams',
        route: '/live-streams-management/live-streams',
      },
      {
        displayName: 'YouTube Stream Keys',
        route: '/live-streams-management/youtube-stream-keys',
      },
    ],
  },
  {
    displayName: 'Ads Management',
    iconName: 'speakerphone',
    children: [
      {
        displayName: 'Brand Partners',
        route: '/ads-management/brand-partners',
      },
      {
        displayName: 'Campaigns',
        route: '/ads-management/campaigns',
      },
      {
        displayName: 'Creatives',
        route: '/ads-management/creatives',
      },
      {
        displayName: 'Live Takes (Watch)',
        route: '/ads-management/live-takes',
      },
    ],
  },
  {
    displayName: 'Shop',
    iconName: 'shopping-cart',
    children: [
      {
        displayName: 'Brands',
        route: '/shop-management/brands',
      },
      {
        displayName: 'Categories',
        route: '/shop-management/categories',
      },
      {
        displayName: 'Vendors',
        route: '/shop-management/vendors',
      },
      {
        displayName: 'Products',
        route: '/shop-management/products',
      },
      {
        displayName: 'Orders',
        route: '/shop-management/orders',
      },
    ],
  },

  { navCap: 'Workspace' },
  {
    displayName: 'Notifications',
    iconName: 'bell',
    route: '/notifications',
  },
  {
    displayName: 'Support',
    iconName: 'headset',
    route: '/support',
  },
  {
    displayName: 'Engagement',
    iconName: 'message',
    children: [
      {
        displayName: 'Push Notifications',
        route: '/engagement/push-notifications',
      },
      {
        displayName: 'Push Templates',
        route: '/engagement/push-notification-templates',
      },
    ],
  },
  {
    displayName: 'Settings',
    iconName: 'settings',
    children: [
      {
        displayName: 'System Settings',
        route: '/settings/system-settings',
      },
    ],
  },
];

/** Sidebar for Broadcast Operator staff — flat top-level links (small menu). */
export const broadcastStaffNavItems: NavItem[] = [
  { navCap: 'Overview' },
  {
    displayName: 'Dashboard',
    iconName: 'home',
    route: '/dashboard',
  },
  { navCap: 'Operations' },
  {
    displayName: 'Tournaments Management',
    iconName: 'calendar-event',
    route: '/tournaments-management/tournaments',
  },
  {
    displayName: 'Teams Management',
    iconName: 'users-group',
    route: '/tournaments-management/teams',
  },
  {
    displayName: 'Players Management',
    iconName: 'id',
    route: '/players-management/players',
  },
  {
    displayName: 'Live Streams',
    iconName: 'live-view',
    children: [
      {
        displayName: 'Live Streams',
        route: '/live-streams-management/live-streams',
      },
      {
        displayName: 'YouTube Stream Keys',
        route: '/live-streams-management/youtube-stream-keys',
      },
    ],
  },
];

export function getVisibleNavItems(user: AuthUser | null): NavItem[] {
  if (user?.is_broadcast_staff && !user.is_admin) {
    return broadcastStaffNavItems;
  }

  return navItems;
}
