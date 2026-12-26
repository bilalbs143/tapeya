import { describe, expect, it } from 'vitest';

import { parseAwardVoteError } from './voteError';

describe('parseAwardVoteError', () => {
  it('reads the existing vote from 409 AWARD_VOTE_USER_EXISTS', () => {
    const parsed = parseAwardVoteError({
      status: 409,
      data: {
        message: 'You have already voted in this category.',
        type: 'AWARD_VOTE_USER_EXISTS',
        reason: 'already_voted',
        data: { category_id: 12, nominee_id: 46 },
      },
    });
    expect(parsed).toMatchObject({ kind: 'already_voted', existing: { categoryId: 12, nomineeId: 46 } });
  });

  it('gives friendly copy for the device conflict, 422 and throttling', () => {
    expect(
      parseAwardVoteError({ status: 409, data: { message: 'x', type: 'AWARD_VOTE_DEVICE_EXISTS' } })
    ).toMatchObject({ title: 'Device Already Used' });
    expect(
      parseAwardVoteError({
        status: 422,
        data: {
          message: 'Voting is available in the Tapeya app.',
          type: 'AWARD_VOTE_NOT_ALLOWED',
          reason: 'app_required',
        },
      })
    ).toMatchObject({ kind: 'not_allowed', message: 'Voting is available in the Tapeya app.' });
    expect(parseAwardVoteError({ status: 429, data: { message: 'Too Many Attempts.', type: 'ERROR' } })).toMatchObject({
      title: 'Slow Down',
    });
  });

  it('handles network failures', () => {
    expect(parseAwardVoteError({ status: 'FETCH_ERROR', error: 'TypeError' })).toMatchObject({
      kind: 'other',
      message: 'Could not reach the server. Check your connection.',
    });
  });
});
