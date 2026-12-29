import { RELOAD_STALE } from '@/shared/api/listCache';

import { useGetSuggestedUsersQuery } from '../api/exploreApi';
import { SuggestedForYouCard } from './SuggestedForYouCard';

/** Desktop third column — suggestions first; live/highlights land later. */
export function ExploreRail() {
  const { data: users } = useGetSuggestedUsersQuery({ limit: 20 }, RELOAD_STALE);
  const slice = (users ?? []).slice(0, 5);

  if (!slice.length) return null;

  return <SuggestedForYouCard users={slice} />;
}
