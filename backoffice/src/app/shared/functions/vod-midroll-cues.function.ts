/** Parse admin mid-roll cue fields (seconds, mm:ss, or h:mm:ss). */

export type ParseCueListResult = { ok: true; cues: number[] | null } | { ok: false; error: string };

/** Mirrors AdsSettings VOD mid-roll policy (System Settings → Ads). */
export type VodMidrollCuePolicy = {
  intervalSec: number;
  minDurationSec: number;
  tailBufferSec: number;
  maxCues: number;
  minFirstCueSec: number;
  minGapSec: number;
};

export const DEFAULT_VOD_MIDROLL_CUE_POLICY: VodMidrollCuePolicy = {
  intervalSec: 480,
  minDurationSec: 480,
  tailBufferSec: 60,
  maxCues: 3,
  minFirstCueSec: 60,
  minGapSec: 120,
};

export function midrollCuesHint(policy: VodMidrollCuePolicy = DEFAULT_VOD_MIDROLL_CUE_POLICY): string {
  return `Optional overrides (seconds or mm:ss). Leave empty for defaults. Min ${policy.minFirstCueSec}s first cue, ${policy.minGapSec}s gap.`;
}

export function midrollDefaultsHint(policy: VodMidrollCuePolicy = DEFAULT_VOD_MIDROLL_CUE_POLICY): string {
  const minMin = Math.round(policy.minDurationSec / 60);
  return `Off uses default timing when duration ≥ ${minMin} min (every ${Math.round(policy.intervalSec / 60)} min, from System Settings → Ads).`;
}

export function midrollDurationHint(policy: VodMidrollCuePolicy = DEFAULT_VOD_MIDROLL_CUE_POLICY): string {
  const minMin = Math.round(policy.minDurationSec / 60);
  return `Used for default mid-roll timing (${minMin}+ min).`;
}

export function formatCueList(cues: number[] | null | undefined): string {
  return (cues ?? []).map((sec) => formatCueSeconds(sec)).join(', ');
}

export function formatCueSeconds(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseOptionalPositiveInt(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 1) return null;
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.round(n);
}

/**
 * @param midrollDisabled when true, always returns [] (explicit none)
 * @param durationSeconds optional — warns/errors if a cue is past duration
 * @param policy from Ads system settings (defaults match AdsSettings seed)
 */
export function parseCueList(
  raw: unknown,
  opts?: {
    midrollDisabled?: boolean;
    durationSeconds?: number | null;
    policy?: VodMidrollCuePolicy;
  }
): ParseCueListResult {
  const policy = opts?.policy ?? DEFAULT_VOD_MIDROLL_CUE_POLICY;

  if (opts?.midrollDisabled) {
    return { ok: true, cues: [] };
  }

  if (raw === null || raw === undefined) {
    return { ok: true, cues: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Mid-roll cues must be text (e.g. 8:00, 16:00).' };
  }

  const text = raw.trim();
  if (!text) {
    return { ok: true, cues: null };
  }

  const parts = text.split(/[,;\s]+/).filter((p) => p.length > 0);
  const cues: number[] = [];
  for (const part of parts) {
    const sec = parseCueToken(part);
    if (sec == null) {
      return {
        ok: false,
        error: `Invalid cue "${part}". Use seconds (480) or time (8:00 / 1:05:00).`,
      };
    }
    if (sec < policy.minFirstCueSec) {
      return {
        ok: false,
        error: `Cue "${part}" is too early (minimum ${policy.minFirstCueSec} seconds).`,
      };
    }
    cues.push(sec);
  }

  const unique = Array.from(new Set(cues)).sort((a, b) => a - b);
  for (let i = 1; i < unique.length; i++) {
    if (unique[i] - unique[i - 1] < policy.minGapSec) {
      return {
        ok: false,
        error: `Mid-roll cues need at least ${policy.minGapSec} seconds between each other.`,
      };
    }
  }

  const duration = opts?.durationSeconds ?? null;
  if (duration != null && duration > 0) {
    const maxCue = duration - policy.tailBufferSec;
    for (const cue of unique) {
      if (cue > maxCue) {
        return {
          ok: false,
          error: `Cue ${formatCueSeconds(cue)} is too close to the end (duration ${duration}s).`,
        };
      }
    }
  }

  return { ok: true, cues: unique };
}

/** Map System Settings Ads keys → mid-roll policy. */
export function vodMidrollPolicyFromSettings(rows: { key: string; value: string | number | null }[]): VodMidrollCuePolicy {
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const positive = (key: string, fallback: number): number => {
    const raw = map.get(key);
    const n = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
  };
  /** Tail buffer may be 0 (no end cushion) — treat only NaN/negative as missing. */
  const nonNegative = (key: string, fallback: number): number => {
    const raw = map.get(key);
    const n = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
  };
  return {
    intervalSec: positive('ads_vod_midroll_interval_sec', DEFAULT_VOD_MIDROLL_CUE_POLICY.intervalSec),
    minDurationSec: positive('ads_vod_midroll_min_duration_sec', DEFAULT_VOD_MIDROLL_CUE_POLICY.minDurationSec),
    tailBufferSec: nonNegative('ads_vod_midroll_tail_buffer_sec', DEFAULT_VOD_MIDROLL_CUE_POLICY.tailBufferSec),
    maxCues: positive('ads_vod_midroll_max_cues', DEFAULT_VOD_MIDROLL_CUE_POLICY.maxCues),
    minFirstCueSec: positive('ads_vod_midroll_min_first_cue_sec', DEFAULT_VOD_MIDROLL_CUE_POLICY.minFirstCueSec),
    minGapSec: positive('ads_vod_midroll_min_gap_sec', DEFAULT_VOD_MIDROLL_CUE_POLICY.minGapSec),
  };
}

function parseCueToken(token: string): number | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.round(n);
  }

  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts.some((p) => !/^\d+$/.test(p))) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  let sec = 0;
  if (nums.length === 3) {
    sec = nums[0] * 3600 + nums[1] * 60 + nums[2];
  } else {
    sec = nums[0] * 60 + nums[1];
  }
  return sec > 0 ? sec : null;
}
