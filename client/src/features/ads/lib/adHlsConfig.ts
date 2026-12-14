/** Lowest rung first so the first segment is small; ABR climbs after the first frame. */
export const AD_HLS_CONFIG = {
  enableWorker: true,
  startLevel: 0,
  capLevelToPlayerSize: true,
} as const;
