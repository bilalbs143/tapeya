import { useLocation } from 'react-router-dom';

import { useLogoutMutation, useMeQuery } from '@/features/auth';
import { useGetSidebarInterestCampaignQuery } from '@/features/interest';

import { userCanApplyAsSeller, userHasVendorAccess } from '@/entities/user';

import { APP_PATHS } from '@/shared/config/paths';
import { cn } from '@/shared/lib/cn';
import { openExternalStoreUrl } from '@/shared/native/storeLinks';
import { useStoreLinks } from '@/shared/native/useStoreLinks';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { NAV_ICONS } from '@/shared/ui/icons';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { toast } from '@/shared/ui/toast';

import { buildNavGroups } from './navGroups';
import { NavGroupList, NavInterestBanner } from './navMenu';
import { ShellLink } from './ShellLink';
import { ShellPrimaryCtas } from './ShellPrimaryCtas';

type SideNavUser = {
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
};

type SideNavProps = {
  className?: string;
  user?: SideNavUser | null;
};

/** Desktop grouped nav — same IA as phone drawer, plus Fan Awards. Only mounted when authenticated. */
export function SideNav({ className, user }: SideNavProps) {
  const { pathname } = useLocation();
  const { data: me } = useMeQuery();
  const { data: sidebarInterestPayload } = useGetSidebarInterestCampaignQuery();
  const [logout, { isLoading: loggingOut }] = useLogoutMutation();
  const { iosStoreUrl, playStoreUrl } = useStoreLinks();
  const sidebarCampaign = sidebarInterestPayload?.campaign;
  const groups = buildNavGroups({
    hasStore: userHasVendorAccess(me),
    canApplyAsSeller: userCanApplyAsSeller(me),
    withAwards: true,
  });

  async function handleLogout() {
    await logout().unwrap();
    window.location.assign(APP_PATHS.login);
  }

  function openIosStore() {
    if (iosStoreUrl) {
      openExternalStoreUrl(iosStoreUrl);
      return;
    }
    toast({ title: 'iOS App Is Coming Soon', tone: 'info' });
  }

  function openAndroidStore() {
    if (playStoreUrl) {
      openExternalStoreUrl(playStoreUrl);
      return;
    }
    toast({ title: 'Android App Is Coming Soon', tone: 'info' });
  }

  return (
    <aside
      aria-label="Primary"
      className={cn(
        // Pin footer: scroll only the nav list — avoids Get the App colliding with last rows.
        'border-border-subtle bg-surface flex h-full w-[312px] shrink-0 flex-col overflow-hidden border-r py-3',
        className
      )}
    >
      <div className="shrink-0 px-2.5 pb-2">
        <ShellPrimaryCtas canBroadcast={Boolean(me?.canBroadcast)} />
        {sidebarCampaign ? <NavInterestBanner campaign={sidebarCampaign} pathname={pathname} className="mt-2" /> : null}
      </div>

      <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2.5 pt-0.5 pb-2">
        <NavGroupList pathname={pathname} groups={groups} />
      </nav>

      <div className="border-border-subtle shrink-0 border-t px-2.5 pt-2.5">
        <div className="border-border-subtle bg-surface rounded-panel border p-3">
          <p className="text-2xs font-bold text-ink">Get the App</p>
          <p className="text-muted mt-1 text-2xs leading-relaxed text-pretty">
            Scoring, live streams and reels work best on your phone.
          </p>
          <div className="mt-2 flex gap-1.5">
            <Button type="button" variant="secondary" size="sm" className="min-w-0 flex-1" onClick={openIosStore}>
              iOS
            </Button>
            <Button type="button" variant="secondary" size="sm" className="min-w-0 flex-1" onClick={openAndroidStore}>
              Android
            </Button>
          </div>
        </div>

        <p className="type-overline text-dim mt-2.5 px-1 pb-1">Appearance</p>
        <ThemeToggle variant="segment" className="mb-1" />

        <button
          type="button"
          disabled={loggingOut}
          className="text-danger-text mt-0.5 flex h-10 w-full items-center gap-2.5 rounded-field px-4 text-body-sm font-semibold disabled:opacity-50"
          onClick={() => void handleLogout()}
        >
          {NAV_ICONS.logout}
          Log Out
        </button>

        {user ? (
          <ShellLink
            to={APP_PATHS.you}
            aria-label={`Profile, ${user.name}`}
            className="bg-page-deep border-border-subtle mt-1.5 flex items-center gap-2.5 rounded-panel border p-2.5"
          >
            <Avatar src={user.avatarUrl ?? undefined} name={user.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-2xs font-bold text-ink">{user.name}</span>
              {user.handle ? <span className="text-dim block truncate text-2xs">@{user.handle}</span> : null}
            </span>
          </ShellLink>
        ) : null}
      </div>
    </aside>
  );
}
