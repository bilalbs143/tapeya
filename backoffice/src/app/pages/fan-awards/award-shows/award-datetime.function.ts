import { formatInstant, parseInstant } from 'src/app/shared/functions/date-contract';

/** `HH:mm` of an API instant, for a time input next to a date picker. */
export function timeOf(value: string | null | undefined): string {
  const d = parseInstant(value);
  if (!d) return '';
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

/** API instant from a date picker and a time input; null without a date. */
export function toIsoDateTime(date: Date | null, time: string | null): string | null {
  if (!date) return null;
  const [h = '0', m = '0'] = (time || '00:00').split(':');
  const d = new Date(date);
  d.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
  return formatInstant(d);
}

export const MISSING_VOTING_DATE = 'Pick a Date for the Voting Time, or Clear the Time.';

/** A voting time was entered without its date, so `toIsoDateTime` would drop it. */
export function missingVotingDate(form: {
  voting_opens_at_date: Date | null;
  voting_opens_at_time: string | null;
  voting_closes_at_date: Date | null;
  voting_closes_at_time: string | null;
}): boolean {
  return (
    (!!form.voting_opens_at_time && !form.voting_opens_at_date) || (!!form.voting_closes_at_time && !form.voting_closes_at_date)
  );
}
