import { Link, type LinkProps, useLocation } from 'react-router-dom';

import { isReelsImmersivePath } from '@/shared/config/paths';

/**
 * Link for the bottom bar and side menu, which is how people close the reel player. It replaces the
 * player in history: left there, a later Back reopened the closed reel and played it.
 * Links inside the player (author, brand) stay plain `Link`s, so Back returns to the reel.
 */
export function ShellLink(props: Omit<LinkProps, 'replace'>) {
  const { pathname } = useLocation();
  return <Link {...props} replace={isReelsImmersivePath(pathname)} />;
}
