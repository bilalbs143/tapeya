import { useEffect, useEffectEvent, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';

import { APP_PATHS } from '@/shared/config/paths';
import { dialogStore } from '@/shared/dialogs';
import { shouldPromptAppUpdate } from '@/shared/lib/appVersionCompare';
import {
  APP_UPDATE_REMINDER_KEY,
  isDialogReminderCooldownElapsed,
  markDialogReminderShown,
  REPEATING_DIALOG_REMINDER_COOLDOWN_MS,
} from '@/shared/lib/dialogReminderCooldown';
import {
  DOWNLOAD_APP_DELAY_MS,
  DOWNLOAD_APP_RETRY_MS,
  isDownloadAppPromptBlockedPath,
  isDownloadAppPromptPending,
  markDownloadAppPromptShown,
  shouldAutoPromptDownloadApp,
} from '@/shared/lib/downloadAppPrompt';
import { detectMobileWebStorePlatform, resolveDownloadLinksForUserAgent } from '@/shared/native/storeLinks';
import { useNativeStoreVersionInfo } from '@/shared/native/useNativeStoreVersionInfo';
import { useStoreLinks } from '@/shared/native/useStoreLinks';
import { isNativePlatform } from '@/shared/platform/platform';
import { selectAuthHydrated, selectIsAuthenticated } from '@/shared/store/authSlice';
import { useAppSelector } from '@/shared/store/hooks';

const APP_UPDATE_KEY = 'appUpdate' as const;
const DOWNLOAD_APP_KEY = 'downloadApp' as const;
const REMINDER_INTERVAL_MS = REPEATING_DIALOG_REMINDER_COOLDOWN_MS;

/** Signed in: anywhere. Signed out: login and register. Never over the code entry screen. */
function canPromptAppUpdate(pathname: string, isAuthenticated: boolean): boolean {
  if (pathname === APP_PATHS.otp) return false;
  return isAuthenticated || pathname === APP_PATHS.login || pathname === APP_PATHS.register;
}

function closeDialogsByKey(key: typeof APP_UPDATE_KEY | typeof DOWNLOAD_APP_KEY): void {
  for (const entry of dialogStore.getSnapshot()) {
    if (entry.key === key) dialogStore.close(entry.id);
  }
}

function hasOpenDialog(): boolean {
  return dialogStore.getSnapshot().length > 0;
}

/**
 * Soft auto prompts:
 * - native: app-update reminder, on login / register and repeating while logged in
 * - mobile web, logged in: one-time get-the-app, 1 minute after login (any non-blocked route)
 */
export function ProgrammaticDialogPrompts() {
  const { pathname } = useLocation();
  const isHydrated = useAppSelector(selectAuthHydrated);
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { data: me } = useMeQuery(undefined, { skip: !isAuthenticated });
  const isNative = isNativePlatform();

  const { isNativeMobile, isSettingsReady, settingsRows, installedVersion, configuredVersion, storeUrl, storeName } =
    useNativeStoreVersionInfo({ refetchOnAppResume: true });

  const { iosStoreUrl, playStoreUrl } = useStoreLinks();
  const mobilePlatform = detectMobileWebStorePlatform();
  const isMobileWeb = !isNative && mobilePlatform != null;
  const resolvedStores = resolveDownloadLinksForUserAgent({ appStoreUrl: iosStoreUrl, playStoreUrl }, mobilePlatform);
  const hasStoreLink = Boolean(resolvedStores.appStoreUrl || resolvedStores.playStoreUrl);

  const downloadTimerRef = useRef<number | null>(null);
  const downloadDeadlineRef = useRef<number | null>(null);
  const tickDownloadAppPromptRef = useRef<() => void>(() => {});

  const clearDownloadTimer = useEffectEvent(() => {
    if (downloadTimerRef.current == null) return;
    window.clearTimeout(downloadTimerRef.current);
    downloadTimerRef.current = null;
  });

  const tryOpenAppUpdate = useEffectEvent(() => {
    // Until the saved session is read, login may only be a stop on the way home.
    if (!isHydrated || hasOpenDialog() || !canPromptAppUpdate(pathname, isAuthenticated)) return;
    if (!isNativeMobile || !isSettingsReady || !settingsRows?.length) return;

    const installed = installedVersion.trim();
    const configured = configuredVersion.trim();
    const url = storeUrl.trim();
    if (!installed || !configured || !url || !shouldPromptAppUpdate(installed, configured)) {
      return;
    }

    if (!isDialogReminderCooldownElapsed(APP_UPDATE_REMINDER_KEY, REPEATING_DIALOG_REMINDER_COOLDOWN_MS)) {
      return;
    }

    markDialogReminderShown(APP_UPDATE_REMINDER_KEY);
    dialogStore.open(APP_UPDATE_KEY, { storeUrl, storeName });
  });

  const tickDownloadAppPrompt = useEffectEvent(() => {
    downloadTimerRef.current = null;

    const userId = me?.id;
    const base = { userId, isNative, isMobileWeb, hasStoreLink };
    if (!isAuthenticated || !isDownloadAppPromptPending(base)) {
      downloadDeadlineRef.current = null;
      return;
    }

    if (hasOpenDialog() || !shouldAutoPromptDownloadApp({ ...base, pathname })) {
      downloadTimerRef.current = window.setTimeout(() => tickDownloadAppPromptRef.current(), DOWNLOAD_APP_RETRY_MS);
      return;
    }

    markDownloadAppPromptShown(userId as string | number);
    downloadDeadlineRef.current = null;
    dialogStore.open(DOWNLOAD_APP_KEY, {
      appStoreUrl: resolvedStores.appStoreUrl,
      playStoreUrl: resolvedStores.playStoreUrl,
    });
  });

  useEffect(() => {
    tickDownloadAppPromptRef.current = () => tickDownloadAppPrompt();
  });

  // Pathname is intentionally omitted — navigation must not restart the 1-minute wait.
  useEffect(() => {
    const userId = me?.id;
    const base = { userId, isNative, isMobileWeb, hasStoreLink };

    if (!isAuthenticated || !isDownloadAppPromptPending(base)) {
      clearDownloadTimer();
      downloadDeadlineRef.current = null;
      return undefined;
    }

    if (downloadDeadlineRef.current == null) {
      downloadDeadlineRef.current = Date.now() + DOWNLOAD_APP_DELAY_MS;
    }

    const delayMs = Math.max(0, downloadDeadlineRef.current - Date.now());
    clearDownloadTimer();
    downloadTimerRef.current = window.setTimeout(() => tickDownloadAppPromptRef.current(), delayMs);

    return () => clearDownloadTimer();
  }, [isAuthenticated, isNative, isMobileWeb, hasStoreLink, me?.id]);

  useEffect(() => {
    if (!isAuthenticated) {
      closeDialogsByKey(DOWNLOAD_APP_KEY);
      clearDownloadTimer();
      downloadDeadlineRef.current = null;
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (pathname === APP_PATHS.otp) {
      closeDialogsByKey(APP_UPDATE_KEY);
    }
    if (isDownloadAppPromptBlockedPath(pathname)) {
      closeDialogsByKey(DOWNLOAD_APP_KEY);
    }
  }, [pathname]);

  // Signed out it only shows on opening a screen — a timer would interrupt someone filling the form.
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const id = window.setInterval(() => tryOpenAppUpdate(), REMINDER_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [isAuthenticated]);

  useEffect(() => {
    tryOpenAppUpdate();
  }, [
    isHydrated,
    isAuthenticated,
    pathname,
    isNativeMobile,
    isSettingsReady,
    settingsRows?.length,
    installedVersion,
    configuredVersion,
    storeUrl,
  ]);

  return null;
}
