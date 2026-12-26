import { getApiErrorMessage, getHttpStatus } from '@/shared/api/errors';

import { type AwardVote, awardVoteFailureSchema } from '../model/schemas';

export type AwardVoteError =
  /** 409 — the viewer already voted here; `existing` is their recorded vote when the server sent it. */
  | { kind: 'already_voted'; title: string; message: string; existing: AwardVote | null }
  /** 422 — voting closed / not eligible / web client / bad nominee. Server copy is user-facing. */
  | { kind: 'not_allowed'; title: string; message: string }
  | { kind: 'other'; title: string; message: string };

/** Map a `castAwardVote` failure (RTK `FetchBaseQueryError`, or a network / parse error) to copy. */
export function parseAwardVoteError(error: unknown): AwardVoteError {
  const data = typeof error === 'object' && error !== null && 'data' in error ? error.data : undefined;
  const body = awardVoteFailureSchema.safeParse(data);
  const failure = body.success ? body.data : null;

  switch (failure?.type) {
    case 'AWARD_VOTE_USER_EXISTS':
      return {
        kind: 'already_voted',
        title: 'Already Voted',
        message: "You've already voted in this category. Votes can't be changed.",
        existing: failure.data ?? null,
      };
    case 'AWARD_VOTE_DEVICE_EXISTS':
      return {
        kind: 'other',
        title: 'Device Already Used',
        message: 'This device has already been used to vote in this category.',
      };
    case 'AWARD_VOTE_NOT_ALLOWED':
      return {
        kind: 'not_allowed',
        title: "Can't Vote",
        message: failure.message?.trim() || "You can't vote right now.",
      };
  }

  if (getHttpStatus(error) === 429) {
    return { kind: 'other', title: 'Slow Down', message: 'Too many attempts. Try again in a moment.' };
  }

  return {
    kind: 'other',
    title: "Couldn't Record Vote",
    message: getApiErrorMessage(error, 'Something went wrong. Please try again.'),
  };
}
