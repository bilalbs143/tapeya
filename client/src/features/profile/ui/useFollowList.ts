import { useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';

import { userHandle } from '@/entities/user';

import { APP_PATHS } from '@/shared/config/paths';
import { useCursorLoadMore } from '@/shared/hooks/useCursorLoadMore';
import { useListCursor } from '@/shared/hooks/useListCursor';
import { useAppSelector } from '@/shared/store/hooks';

import {
  selectLoadedFollowCursor,
  useGetUserFollowListQuery,
  useGetUserProfileQuery,
  useLookupUsersQuery,
} from '../api/profileApi';
import {
  followListEmptyDescription,
  followListEmptyTitle,
  type FollowListKind,
  followListSubtitle,
  followListTitle,
} from '../lib/followList';
import { parseProfileHandle } from '../lib/resolveHandle';

const PER_PAGE = 20;

function kindFromPath(pathname: string): FollowListKind | null {
  if (pathname.endsWith('/followers')) return 'followers';
  if (pathname.endsWith('/following')) return 'following';
  return null;
}

/** Resolve profile handle + infinite followers/following directory. */
export function useFollowList() {
  const { handle: rawHandle } = useParams();
  const { pathname } = useLocation();
  const kind = kindFromPath(pathname);
  const parsed = parseProfileHandle(rawHandle);
  const navigate = useNavigate();

  const lookupSearch = parsed?.kind === 'nickname' ? parsed.nickname : '';
  const {
    data: lookupHits,
    isLoading: lookupLoading,
    isError: lookupError,
  } = useLookupUsersQuery(lookupSearch, { skip: parsed?.kind !== 'nickname' });

  const userId = useMemo(() => {
    if (!parsed) return null;
    if (parsed.kind === 'id') return parsed.id;
    const needle = parsed.nickname.toLowerCase();
    const hit = lookupHits?.find((u) => u.nickname?.trim().toLowerCase() === needle);
    return hit?.id ?? null;
  }, [parsed, lookupHits]);

  const resolving = parsed?.kind === 'nickname' && lookupLoading;
  const resolveFailed =
    parsed?.kind === 'nickname' && !lookupLoading && (lookupError || (lookupHits != null && userId == null));

  const { data: me } = useMeQuery();
  const isOwn = Boolean(me && userId != null && me.id === userId);

  const { data: profile } = useGetUserProfileQuery(userId ?? 0, {
    skip: userId == null || isOwn,
  });

  const subjectHandle =
    isOwn && me
      ? userHandle(me)
      : profile
        ? userHandle(profile)
        : parsed?.kind === 'nickname'
          ? parsed.nickname
          : rawHandle?.trim() || 'player';

  const { cursor, setCursor, refetchOnMountOrArgChange } = useListCursor(
    useAppSelector((state) => selectLoadedFollowCursor(state, userId == null || kind == null ? null : { userId, kind }))
  );
  const listEnabled = kind != null && userId != null && !resolveFailed;
  const {
    data: page,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useGetUserFollowListQuery(
    { userId: userId ?? 0, kind: kind ?? 'followers', cursor, perPage: PER_PAGE },
    { skip: !listEnabled, refetchOnMountOrArgChange }
  );

  const users = page?.items ?? [];
  const { canLoadMore, loadingMore, loadMoreRef } = useCursorLoadMore({
    enabled: listEnabled,
    cursor,
    onCursorChange: setCursor,
    page,
    itemCount: users.length,
    isFetching,
    refetch,
    pageRoot: true,
  });

  function goBack() {
    if (window.history.length > 1) navigate(-1);
    else if (isOwn) navigate(APP_PATHS.you);
    else if (rawHandle) navigate(`${APP_PATHS.user}/${encodeURIComponent(rawHandle)}`);
    else navigate(APP_PATHS.home);
  }

  return {
    kind,
    title: kind ? followListTitle(kind) : 'Connections',
    subtitle: kind ? followListSubtitle(kind, subjectHandle) : 'Players',
    emptyTitle: kind ? followListEmptyTitle(kind) : 'No One Here',
    emptyDescription: kind ? followListEmptyDescription(kind, isOwn) : undefined,
    isOwn,
    users,
    invalid: kind == null || parsed == null || resolveFailed,
    resolving: resolving || (listEnabled && isLoading && !page),
    isLoading: listEnabled && isLoading && !page,
    isError: Boolean(listEnabled && isError),
    refetch,
    canLoadMore,
    loadingMore,
    loadMoreRef,
    goBack,
    goDiscover: () => navigate(APP_PATHS.discover),
  };
}
