import { useEffect } from 'react';

import { useAppDispatch } from '@/shared/store/hooks';

import { awardsApi } from '../api/awardsApi';
import type { AwardShow } from '../model/schemas';
import { nextVotingChangeAt } from './awardDisplay';

/** Just past the moment, so the server has flipped too. */
const SETTLE_MS = 1_000;
/** Spread, so every open app doesn't ask in the same second. */
const JITTER_MS = 3_000;
/** The server may not agree yet (phone clocks run fast or slow), so ask again. */
const RETRY_MS = 15_000;
/** `setTimeout` overflows past ~24 days; nobody keeps a page open that long. */
const MAX_WAIT_MS = 24 * 60 * 60 * 1000;

/**
 * Refetch the awards on screen when voting is next due to open or close, so Vote buttons follow the
 * countdown. The server stays the judge: the phone's clock only decides when to ask.
 */
export function useAwardWindowRefresh(
  shows: Pick<AwardShow, 'slug' | 'status' | 'votingOpen' | 'timeline' | 'resultsVisible'>[]
) {
  const dispatch = useAppDispatch();
  const next = shows
    .map((show) => ({ slug: show.slug, at: nextVotingChangeAt(show) }))
    .reduce<{ slug: string; at: number } | null>(
      (soonest, { slug, at }) => (at != null && (soonest == null || at < soonest.at) ? { slug, at } : soonest),
      null
    );
  const slug = next?.slug;
  const changeAt = next?.at;

  useEffect(() => {
    if (!slug || changeAt == null) return;
    const wait = changeAt - Date.now();
    if (wait > MAX_WAIT_MS) return;

    let timer = 0;
    const refresh = () => {
      dispatch(
        awardsApi.util.invalidateTags([
          { type: 'AwardShow', id: 'HUB' },
          { type: 'AwardShow', id: slug },
          { type: 'AwardViewer', id: slug },
        ])
      );
      timer = window.setTimeout(refresh, RETRY_MS);
    };
    timer = window.setTimeout(refresh, Math.max(0, wait) + SETTLE_MS + Math.random() * JITTER_MS);
    return () => window.clearTimeout(timer);
  }, [changeAt, dispatch, slug]);
}
