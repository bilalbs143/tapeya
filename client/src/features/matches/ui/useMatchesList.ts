import { useNavigate } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';

import { RELOAD_STALE } from '@/shared/api/listCache';
import { APP_PATHS } from '@/shared/config/paths';

import { useGetMyMatchesQuery } from '../api/matchesApi';
import { filterSectionedMatches, matchesListScorerFirstName, matchesListSubtitle } from '../lib/matchesList';
import type { Match } from '../model/schemas';
import { matchRoutes } from '../routes';

/** Scorer hub list (quick + staffed tournament) + subtitle for MatchesListPage. */
export function useMatchesList() {
  const navigate = useNavigate();
  const { data: me } = useMeQuery();
  const { data, isLoading, isError, refetch } = useGetMyMatchesQuery(undefined, RELOAD_STALE);

  const scorer = matchesListScorerFirstName(me?.nickname, me?.name);
  const subtitle = matchesListSubtitle(scorer);
  const matches = filterSectionedMatches(data?.items);

  /** Live resume + scheduled start — same scoring desk. */
  function onScore(match: Match) {
    navigate(matchRoutes.score(match.id));
  }

  function onSaveToss(match: Match) {
    navigate(matchRoutes.toss(match.id));
  }

  function onOpen(match: Match) {
    navigate(matchRoutes.card(match.id));
  }

  function goHome() {
    navigate(APP_PATHS.home);
  }

  return {
    subtitle,
    matches,
    isLoading,
    isError,
    refetch,
    onScore,
    onSaveToss,
    onOpen,
    goHome,
  };
}
