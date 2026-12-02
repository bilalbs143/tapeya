import { afterEach, describe, expect, it } from 'vitest';

import {
  downloadAppPromptShownKey,
  hasDownloadAppPromptBeenShown,
  isDownloadAppPromptBlockedPath,
  isDownloadAppPromptPending,
  markDownloadAppPromptShown,
  shouldAutoPromptDownloadApp,
} from './downloadAppPrompt';

describe('downloadAppPrompt', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('blocks auth and immersive paths only', () => {
    expect(isDownloadAppPromptBlockedPath('/login')).toBe(true);
    expect(isDownloadAppPromptBlockedPath('/reels/9')).toBe(true);
    expect(isDownloadAppPromptBlockedPath('/matches/3/score')).toBe(true);
    expect(isDownloadAppPromptBlockedPath('/')).toBe(false);
    expect(isDownloadAppPromptBlockedPath('/shop')).toBe(false);
  });

  it('is pending once for mobile web until shown', () => {
    const base = { userId: 7, isNative: false, isMobileWeb: true, hasStoreLink: true };
    expect(isDownloadAppPromptPending(base)).toBe(true);
    expect(shouldAutoPromptDownloadApp({ ...base, pathname: '/shop' })).toBe(true);
    expect(shouldAutoPromptDownloadApp({ ...base, pathname: '/reels' })).toBe(false);
    expect(isDownloadAppPromptPending({ ...base, isNative: true })).toBe(false);

    markDownloadAppPromptShown(7);
    expect(localStorage.getItem(downloadAppPromptShownKey(7))).toBe('1');
    expect(hasDownloadAppPromptBeenShown(7)).toBe(true);
    expect(isDownloadAppPromptPending(base)).toBe(false);
  });
});
