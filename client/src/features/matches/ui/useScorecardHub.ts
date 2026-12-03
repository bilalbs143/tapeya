import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useGetMatchFeedQuery } from '@/features/tournaments';

import { scorecardHubShowsTournamentChips, type ScorecardHubTournamentFilter } from '../lib/scorecardHub';

/** Public scorecard feed (open tournaments) — server-filtered by tournament, paged with Load More. */
export function useScorecardHub() {
  const navigate = useNavigate();
  const [tournamentId, setTournamentFilter] = useState<ScorecardHubTournamentFilter>('all');
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, isError, refetch } = useGetMatchFeedQuery({
    tournamentId: tournamentId === 'all' ? null : tournamentId,
    page,
  });

  const matches = data?.matches ?? [];
  const tournaments = data?.tournaments ?? [];
  const showTournamentChips = scorecardHubShowsTournamentChips(tournaments.length);
  const hasMore = data?.nextPage != null;

  function setTournamentId(next: ScorecardHubTournamentFilter) {
    setTournamentFilter(next);
    setPage(1);
  }

  function loadMore() {
    if (data?.nextPage != null && !isFetching) setPage(data.nextPage);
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
