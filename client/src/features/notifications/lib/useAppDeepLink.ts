import { useEffect, useEffectEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { dispatchDeepLinkNavigation, pathFromDeepLinkUrl } from '@/shared/lib/deepLinks';
import { isNativePlatform } from '@/shared/platform/platform';

/** Capacitor `appUrlOpen` + cold-start launch URL → in-app navigation. */

export function useAppDeepLink() {
  const navigate = useNavigate();
  const location = useLocation();

  // `navigate` is a new function after every path change. As an effect dependency it re-read the
  // launch URL on each screen change and pulled the user back to a link they had already left
  // (on iOS `getLaunchUrl` is the last link opened, not only the one that started the app).
  const openUrl = useEffectEvent((url: string) => {
    dispatchDeepLinkNavigation(navigate, pathFromDeepLinkUrl(url), { currentPath: location.pathname });
  });

  useEffect(() => {
    if (!isNativePlatform()) return undefined;

    let remove: (() => void) | undefined;
    let cancelled = false;

    void import('@capacitor/app').then(({ App }) => {
      if (cancelled) return;

      void App.addListener('appUrlOpen', ({ url }) => {
        if (!cancelled) openUrl(url);
      }).then((listener) => {
        if (cancelled) {
          void listener.remove();
          return;
        }
        remove = () => {
          void listener.remove();
        };
      });

      void App.getLaunchUrl?.()
        .then((result) => {
          if (result?.url && !cancelled) openUrl(result.url);
        })
        .catch(() => {
          // getLaunchUrl unavailable on some platforms — ignore.
        });
    });

    return () => {
      cancelled = true;
      remove?.();
    };
  }, []);
}
