import { formatCalendarDate, formatInstant, parseCalendarDate, parseInstant } from './date-contract';

describe('date-contract', () => {
  describe('calendar dates (local)', () => {
    it('parses YYYY-MM-DD as local midnight', () => {
      const d = parseCalendarDate('2026-03-15');
      expect(d).not.toBeNull();
      expect(d!.getFullYear()).toBe(2026);
      expect(d!.getMonth()).toBe(2);
      expect(d!.getDate()).toBe(15);
    });

    it('round-trips without UTC day shift', () => {
      const d = parseCalendarDate('2026-01-01');
      expect(formatCalendarDate(d)).toBe('2026-01-01');
    });

    it('formats local calendar day even near UTC boundaries', () => {
      const local = new Date(2026, 5, 1, 0, 0, 0);
      expect(formatCalendarDate(local)).toBe('2026-06-01');
    });

    it('returns null for empty input', () => {
      expect(parseCalendarDate(null)).toBeNull();
      expect(formatCalendarDate(null)).toBeNull();
    });

    it('returns null for impossible calendar days (no rollover)', () => {
      expect(parseCalendarDate('2026-02-31')).toBeNull();
      expect(parseCalendarDate('2026-13-01')).toBeNull();
      expect(parseCalendarDate('2026-00-10')).toBeNull();
    });

    it('returns null for non YYYY-MM-DD strings (no Date() timezone fallback)', () => {
      expect(parseCalendarDate('03/15/2026')).toBeNull();
      expect(parseCalendarDate('not-a-date')).toBeNull();
      expect(parseCalendarDate('15-03-2026')).toBeNull();
    });

    it('accepts ISO datetimes by taking the calendar day prefix only', () => {
      const d = parseCalendarDate('2026-03-15T23:30:00.000Z');
      expect(formatCalendarDate(d)).toBe('2026-03-15');
    });
  });

  describe('instants (UTC ISO)', () => {
    it('parses ISO instants', () => {
      const d = parseInstant('2026-03-15T12:00:00.000Z');
      expect(d).not.toBeNull();
      expect(d!.toISOString()).toBe('2026-03-15T12:00:00.000Z');
    });

    it('serializes with toISOString', () => {
      const d = new Date('2026-03-15T12:00:00.000Z');
      expect(formatInstant(d)).toBe('2026-03-15T12:00:00.000Z');
    });
  });
});
