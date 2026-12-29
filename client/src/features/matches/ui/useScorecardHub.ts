import { useNavigate } from 'react-router-dom';

import { selectLoadedMatchFeedPage, useGetMatchFeedQuery } from '@/features/tournaments';

import { useEntryState } from '@/shared/hooks/useEntryState';
import { useListCursor } from '@/shared/hooks/useListCursor';
import { useAppSelector } from '@/shared/store/hooks';

import { scorecardHubShowsTournamentChips, type ScorecardHubTournamentFilter } from '../lib/scorecardHub';

/** Public scorecard feed (open tournaments) — server-filtered by tournament, paged with Load More. */
export function useScorecardHub() {
  const navigate = useNavigate();
  const [tournamentId, setTournamentFilter] = useEntryState<ScorecardHubTournamentFilter>(
    'scorecard-tournament',
    'all'
  );
  const filterId = tournamentId === 'all' ? null : tournamentId;
  const { cursor, setCursor, restart, refetchOnMountOrArgChange } = useListCursor(
    useAppSelector((state) => selectLoadedMatchFeedPage(state, filterId))
  );
  const page = cursor ?? 1;
  const { data, isLoading, isFetching, isError, refetch } = useGetMatchFeedQuery(
    { tournamentId: filterId, page },
    { refetchOnMountOrArgChange }
  );

  const matches = data?.matches ?? [];
  const tournaments = data?.tournaments ?? [];
  const showTournamentChips = scorecardHubShowsTournamentChips(tournaments.length);
  const hasMore = data?.nextPage != null;

  function setTournamentId(next: ScorecardHubTournamentFilter) {
    setTournamentFilter(next);
    restart();
  }

  function loadMore() {
    if (data?.nextPage != null && !isFetching) setCursor(data.nextPage);
  }

  function goBack() {
    navigate(-1);
  }

  return {
    tournamentId,
    setTournamentId,
    matches,
    tournaments,
    showTournamentChips,
    isLoading,
    isError,
    refetch,
    hasMore,
    loadingMore: isFetching && page > 1,
    loadMore,
    goBack,
  };
}
