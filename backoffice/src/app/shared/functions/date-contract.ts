/**
 * Backoffice date contract (Phase 0 — lock before p-datepicker migration).
 *
 * Two shapes exist in the API and must not be mixed:
 *
 * 1. **Calendar date** (`YYYY-MM-DD`) — DOB, tournament start/end, campaign calendar days.
 * Use the user's local calendar; never `toISOString().slice(0, 10)` (UTC shift).
 *
 * 2. **Instant** (ISO-8601 with offset/Z) — timestamps with a real time component
 * (ad `starts_at`, discount windows). Serialize with `toISOString()`.
 *
 * Display locale for datepickers stays `en-CA` (ISO-style input).
 */

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse API `YYYY-MM-DD` into a local Date at local midnight. Invalid / non-calendar → null. */
export function parseCalendarDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  // Calendar fields must be YYYY-MM-DD (optionally followed by a time — we only take the day).
  // Do not fall back to `new Date(value)` — that reintroduces timezone day-shifts.
  const day = value.length >= 10 ? value.slice(0, 10) : value;
  const match = CALENDAR_DAY.exec(day);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) {
    return null;
  }
  const local = new Date(year, month - 1, date);
  // Reject rollover (e.g. 2026-02-31 → Mar 3).
  if (local.getFullYear() !== year || local.getMonth() !== month - 1 || local.getDate() !== date) {
    return null;
  }
  return local;
}

/** Format a Date as local `YYYY-MM-DD` for calendar-date API fields. */
export function formatCalendarDate(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) {
    return null;
  }
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parse an instant for datetime controls; invalid → null. */
export function parseInstant(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Serialize an instant as UTC ISO-8601 for API timestamps. */
export function formatInstant(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) {
    return null;
  }
  return value.toISOString();
}
