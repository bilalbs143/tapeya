/** Keep a list this long after leaving it, so Back finds every page that was loaded. */
export const LIST_KEEP_S = 30 * 60;

/** Opening a list again (not Back) reloads it once the cached copy is older than this. */
export const LIST_FRESH_S = 60;

/** Query option for anything kept `LIST_KEEP_S`: show the cached copy, and reload it if it is old. */
export const RELOAD_STALE = { refetchOnMountOrArgChange: LIST_FRESH_S };
