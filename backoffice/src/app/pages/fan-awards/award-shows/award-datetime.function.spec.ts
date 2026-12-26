import { missingVotingDate, toIsoDateTime } from './award-datetime.function';

describe('award voting dates', () => {
  const date = new Date(2027, 0, 1);
  const empty = {
    voting_opens_at_date: null,
    voting_opens_at_time: '',
    voting_closes_at_date: null,
    voting_closes_at_time: '',
  };

  it('spots a time without its date', () => {
    expect(missingVotingDate(empty)).toBeFalse();
    expect(missingVotingDate({ ...empty, voting_opens_at_date: date })).toBeFalse();
    expect(missingVotingDate({ ...empty, voting_opens_at_time: '10:00' })).toBeTrue();
    expect(missingVotingDate({ ...empty, voting_opens_at_date: date, voting_closes_at_time: '10:00' })).toBeTrue();
  });

  it('joins the date and time in the local zone', () => {
    expect(new Date(toIsoDateTime(date, '10:30')!)).toEqual(new Date(2027, 0, 1, 10, 30));
    expect(toIsoDateTime(null, '10:30')).toBeNull();
  });
});
