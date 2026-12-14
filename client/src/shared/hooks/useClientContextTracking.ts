import { useCallback, useEffect, useRef } from 'react';

import { useUpdateClientContextMutation } from '@/shared/api/clientContextApi';
import { isDue, POLL_INTERVAL_MS, setLastSyncTime, shouldSyncPlatform } from '@/shared/lib/platformTracking';
import { getPlatform } from '@/shared/platform/platform';
import { selectAccessToken } from '@/shared/store/authSlice';
import { useAppSelector } from '@/shared/store/hooks';

/**
 * Syncs client context via PUT /client-context: sends platform; the API detects region from the IP.
 * Fires on token change (skipped right after OTP, which already synced) and at most every 24h.
 */
export function useClientContextTracking() {
  const accessToken = useAppSelector(selectAccessToken);
  const [updateClientContext] = useUpdateClientContextMutation();
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevTokenRef = useRef(accessToken);

  const sync = useCallback(() => {
    const platform = getPlatform();
    void updateClientContext({ platform })
      .unwrap()
      .then(() => setLastSyncTime())
      .catch(() => {
        // best-effort — next login or poll retries
      });
  }, [updateClientContext]);

  useEffect(() => {
    if (!accessToken) {
      prevTokenRef.current = null;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const tokenChanged = accessToken !== prevTokenRef.current;
    prevTokenRef.current = accessToken;

    if (shouldSyncPlatform({ justLoggedIn: tokenChanged })) {
      sync();
    }

    timerRef.current = setInterval(() => {
      if (isDue()) sync();
    }, POLL_INTERVAL_MS);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [accessToken, sync]);
}
