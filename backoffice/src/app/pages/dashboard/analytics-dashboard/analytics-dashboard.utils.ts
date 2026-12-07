import type { StatCardTone } from 'src/app/shared/components/stat-card/stat-card.component';

/**
 * Pure helpers for the Analytics dashboard: number formatting and the
 * plain-English wording. Kept out of the component so they can be unit tested.
 */

const groupFormatter = new Intl.NumberFormat('en-US');
const compactFormatter = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

/** 2,852 under 10k (exact reads better), 12.3K above. */
export function formatCount(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return Math.abs(value) < 10_000 ? groupFormatter.format(Math.round(value)) : compactFormatter.format(value);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = Math.max(0, bytes);
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** 2089 → "34m 49s"; 4000 → "1h 6m"; 42 → "42s". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '—';
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

/** Spoken form for sentences: 2089 → "35 minutes". */
export function describeDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return `${Math.round(seconds)} seconds`;
  if (minutes < 90) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} hours`;
}

/** % change, or null when there is nothing meaningful to compare against. */
export function percentChange(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

export function share(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

export function formatShare(value: number): string {
  if (value > 0 && value < 1) return '<1%';
  return `${Math.round(value)}%`;
}

export interface Trend {
  /** "↑ 15% vs last week" */
  caption: string;
  tone: StatCardTone;
  direction: 'up' | 'down' | 'flat' | 'none';
}

/**
 * Caption + tone for a week-over-week change. Changes under 2% read as
 * "about the same" — noise, not news.
 */
export function trend(current: number | null | undefined, previous: number | null | undefined, comparedTo = 'last week'): Trend {
  const change = percentChange(current, previous);
  if (change == null) return { caption: 'No earlier data to compare', tone: 'muted', direction: 'none' };
  if (Math.abs(change) < 2) return { caption: `About the same as ${comparedTo}`, tone: 'muted', direction: 'flat' };
  const rounded = Math.round(Math.abs(change));
  return change > 0
    ? { caption: `↑ ${rounded}% vs ${comparedTo}`, tone: 'success', direction: 'up' }
    : { caption: `↓ ${rounded}% vs ${comparedTo}`, tone: 'warning', direction: 'down' };
}

/** Regional-indicator flag emoji for an ISO alpha-2 code ("PK" → 🇵🇰). */
export function flagEmoji(code: string | null | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(
    ...code
      .toUpperCase()
      .split('')
      .map((c) => 0x1f1a5 + c.charCodeAt(0))
  );
}

export function countryName(code: string): string {
  try {
    return regionNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** 0 → "12 AM", 13 → "1 PM". */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h < 12 ? 'AM' : 'PM';
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve} ${suffix}`;
}

const DAY_PLURALS: Record<string, string> = {
  Sun: 'Sundays',
  Mon: 'Mondays',
  Tue: 'Tuesdays',
  Wed: 'Wednesdays',
  Thu: 'Thursdays',
  Fri: 'Fridays',
  Sat: 'Saturdays',
};

export function dayPlural(shortDay: string): string {
  return DAY_PLURALS[shortDay] ?? shortDay;
}

export interface HeatmapPeak {
  day: number;
  hour: number;
  value: number;
}

/** Busiest (day, hour) cell, or null for an empty grid. */
export function heatmapPeak(matrix: number[][]): HeatmapPeak | null {
  let peak: HeatmapPeak | null = null;
  matrix.forEach((row, day) =>
    row.forEach((value, hour) => {
      if (value > 0 && (!peak || value > peak.value)) peak = { day, hour, value };
    })
  );
  return peak;
}

/** "Mon, Dec 7" from an ISO date (date-only, no timezone shift). */
export function shortDate(iso: string, withWeekday = false): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(withWeekday ? { weekday: 'short' } : {}),
  });
}

/** "just now", "3 min ago", "2 h ago". */
export function relativeTime(iso: string | null | undefined, now: number): string {
  if (!iso) return '';
  const diff = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

/** "in 5 h 20 min" until an ISO time. */
export function timeUntil(iso: string | null | undefined, now: number): string {
  if (!iso) return '';
  const diff = Math.max(0, new Date(iso).getTime() - now);
  const totalMinutes = Math.round(diff / 60_000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h <= 0) return `in ${m} min`;
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} min`;
}
