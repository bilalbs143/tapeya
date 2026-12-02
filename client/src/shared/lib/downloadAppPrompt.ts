import { APP_PATHS, isLiveImmersivePath, isOperatorScoringPath, isReelsImmersivePath } from '@/shared/config/paths';

/** Wait after login before the one-time mobile-web prompt. */
export const DOWNLOAD_APP_DELAY_MS = 60 * 1000;

/** Retry while the user is on a blocked route after the delay elapses. */
export const DOWNLOAD_APP_RETRY_MS = 15_000;

const SHOWN_KEY_PREFIX = 'tapeya_download_app_prompt_shown_';

export function downloadAppPromptShownKey(userId: string | number): string {
  return `${SHOWN_KEY_PREFIX}${userId}`;
}

export function hasDownloadAppPromptBeenShown(userId: string | number): boolean {
  try {
    return localStorage.getItem(downloadAppPromptShownKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function markDownloadAppPromptShown(userId: string | number): void {
  try {
    localStorage.setItem(downloadAppPromptShownKey(userId), '1');
  } catch {
    // private mode / quota
  }
}

/** Skip auth, overlay, immersive players, and operator scoring. */
export function isDownloadAppPromptBlockedPath(pathname: string): boolean {
  return (
    pathname === APP_PATHS.login ||
    pathname === APP_PATHS.register ||
    pathname === APP_PATHS.otp ||
    pathname.startsWith('/overlay/') ||
    isLiveImmersivePath(pathname) ||
    isReelsImmersivePath(pathname) ||
    isOperatorScoringPath(pathname)
  );
}

export type DownloadAppPromptBase = {
  userId: string | number | null | undefined;
  isNative: boolean;
  isMobileWeb: boolean;
  hasStoreLink: boolean;
};

/** Still waiting for the one-time prompt (ignore route). */
export function isDownloadAppPromptPending(opts: DownloadAppPromptBase): boolean {
  const { userId, isNative, isMobileWeb, hasStoreLink } = opts;
  if (!userId || isNative || !isMobileWeb || !hasStoreLink) return false;
  return !hasDownloadAppPromptBeenShown(userId);
}

/** Ready to open on the current route. */
export function shouldAutoPromptDownloadApp(opts: DownloadAppPromptBase & { pathname: string }): boolean {
  return isDownloadAppPromptPending(opts) && !isDownloadAppPromptBlockedPath(opts.pathname);
}
