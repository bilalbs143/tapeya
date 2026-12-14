import type { HlsConfig } from 'hls.js';

/** Lowest rung first so the first segment is small; ABR climbs after the first frame. */
export const AD_HLS_CONFIG: Partial<HlsConfig> = {
  enableWorker: true,
  startLevel: 0,
  capLevelToPlayerSize: true,
};
