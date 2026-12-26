import { baseApi } from '@/shared/api/baseApi';
import { unwrapData } from '@/shared/api/unwrap';

import { parseAwardVoteError } from '../lib/voteError';
import {
  type AwardShowDocument,
  awardShowDocumentSchema,
  type AwardsHub,
  awardsHubSchema,
  type AwardViewer,
  awardViewerSchema,
  type AwardVote,
  type AwardVoteBody,
  awardVoteSchema,
} from '../model/schemas';

export const awardsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- RTK Query no-arg query
    getAwardsHub: builder.query<AwardsHub, void>({
      query: () => '/awards',
      transformResponse: unwrapData(awardsHubSchema),
      providesTags: [{ type: 'AwardShow', id: 'HUB' }],
    }),

    getAwardShow: builder.query<AwardShowDocument, string>({
      query: (slug) => `/awards/${encodeURIComponent(slug)}`,
      transformResponse: unwrapData(awardShowDocumentSchema),
      providesTags: (_r, _e, slug) => [{ type: 'AwardShow', id: slug }],
    }),

    /** Per-viewer state (eligibility + my votes) — kept out of the cacheable show document. */
    getAwardViewer: builder.query<AwardViewer, string>({
      query: (slug) => `/awards/${encodeURIComponent(slug)}/me`,
      transformResponse: unwrapData(awardViewerSchema),
      providesTags: (_r, _e, slug) => [{ type: 'AwardViewer', id: slug }],
    }),

    /**
     * One vote per fan_vote category — create-only. `X-Platform` / `X-Device-Id` come from `baseApi`.
     * Success and 409 `AWARD_VOTE_USER_EXISTS` (which returns the existing vote) both mark the
     * category as voted in the viewer cache; a 422 re-reads viewer + show (window / eligibility changed).
     */
    castAwardVote: builder.mutation<AwardVote, AwardVoteBody>({
      query: ({ slug, categoryId, nomineeId }) => ({
        url: `/awards/${encodeURIComponent(slug)}/categories/${categoryId}/vote`,
        method: 'POST',
        body: { nominee_id: nomineeId },
      }),
      transformResponse: unwrapData(awardVoteSchema),
      async onQueryStarted({ slug, categoryId }, { dispatch, queryFulfilled }) {
        const markVoted = (vote: AwardVote) => {
          let voted = 0;
          dispatch(
            awardsApi.util.updateQueryData('getAwardViewer', slug, (draft) => {
              draft.votes[String(vote.categoryId)] = vote.nomineeId;
              voted = Object.keys(draft.votes).length;
            })
          );
          // Going back to the hub shows the new progress straight away.
          dispatch(
            awardsApi.util.updateQueryData('getAwardsHub', undefined, (draft) => {
              const ballot = draft.current.find((card) => card.slug === slug)?.ballot;
              if (ballot && voted > 0) ballot.voted = voted;
            })
          );
        };

        try {
          markVoted((await queryFulfilled).data);
        } catch (rejection) {
          const failure = parseAwardVoteError(
            typeof rejection === 'object' && rejection !== null && 'error' in rejection ? rejection.error : rejection
          );
          if (failure.kind === 'already_voted' && failure.existing?.categoryId === categoryId) {
            markVoted(failure.existing);
          } else if (failure.kind === 'already_voted') {
            dispatch(awardsApi.util.invalidateTags([{ type: 'AwardViewer', id: slug }]));
          } else if (failure.kind === 'not_allowed') {
            dispatch(
              awardsApi.util.invalidateTags([
                { type: 'AwardViewer', id: slug },
                { type: 'AwardShow', id: slug },
              ])
            );
          }
        }
      },
    }),
  }),
});

export const { useGetAwardsHubQuery, useGetAwardShowQuery, useGetAwardViewerQuery, useCastAwardVoteMutation } =
  awardsApi;
