import { useNavigate } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';
import { useGetFeedQuery } from '@/features/feed';
import { PROFILE_REELS_PER_PAGE, selectLoadedReelsCursor, useGetReelsQuery } from '@/features/reels';

import { userHandle } from '@/entities/user';

import { RELOAD_STALE } from '@/shared/api/listCache';
import { APP_PATHS } from '@/shared/config/paths';
import { useCursorLoadMore } from '@/shared/hooks/useCursorLoadMore';
import { useEntryState } from '@/shared/hooks/useEntryState';
import { useListCursor } from '@/shared/hooks/useListCursor';
import { shareLink } from '@/shared/native/share';
import { useAppSelector } from '@/shared/store/hooks';
import { toast } from '@/shared/ui/toast';

import { publicProfileShareTitle } from '../lib/publicProfile';
import { type YouProfileTab } from '../lib/youPage';
import { profileRoutes } from '../routes';

/** Own profile shelves (reels / posts / saved) and share for YouPage. */
export function useYouPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useEntryState<YouProfileTab>('profile-tab', 'reels');
  const {
    cursor: reelsCursor,
    setCursor: setReelsCursor,
    restart: restartReels,
    refetchOnMountOrArgChange,
  } = useListCursor(useAppSelector((state) => selectLoadedReelsCursor(state, { tab: 'mine' })));
  const { data: me, isLoading, isError, refetch } = useMeQuery();

  const reelsActive = Boolean(me && tab === 'reels');
  const {
    data: mineReels,
    isLoading: reelsLoading,
    isError: reelsError,
    isFetching: reelsFetching,
    refetch: refetchReels,
  } = useGetReelsQuery(
    { tab: 'mine', cursor: reelsCursor, perPage: PROFILE_REELS_PER_PAGE },
    { skip: !reelsActive, refetchOnMountOrArgChange }
  );

  const reels = mineReels?.items ?? [];
  const {
    canLoadMore: canLoadMoreReels,
    loadingMore: loadingMoreReels,
    loadMoreRef: loadMoreReelsRef,
  } = useCursorLoadMore({
    enabled: reelsActive,
    cursor: reelsCursor,
    onCursorChange: setReelsCursor,
    page: mineReels,
    itemCount: reels.length,
    isFetching: reelsFetching,
    refetch: refetchReels,
    pageRoot: true,
  });

  const {
    data: minePosts,
    isLoading: postsLoading,
    isError: postsError,
    refetch: refetchPosts,
  } = useGetFeedQuery({ tab: 'mine' }, { ...RELOAD_STALE, skip: !me || tab !== 'posts' });
  const {
    data: savedPosts,
    isLoading: savedLoading,
    isError: savedError,
    refetch: refetchSaved,
  } = useGetFeedQuery({ tab: 'saved' }, { ...RELOAD_STALE, skip: !me || tab !== 'saved' });

  const posts = minePosts?.items ?? [];
  const saved = savedPosts?.items ?? [];

  function selectTab(value: string) {
    setTab(value as YouProfileTab);
    restartReels();
  }

  async function handleShare() {
    if (!me) return;
    const handle = userHandle(me);
    const result = await shareLink({
      title: publicProfileShareTitle(me.name, handle),
      url: `${window.location.origin}${APP_PATHS.you}`,
    });
    if (result === 'copied') toast({ title: 'Link Copied', tone: 'success' });
  }

  function goEdit() {
    navigate(APP_PATHS.profile);
  }

  function goCreateReel() {
    navigate(APP_PATHS.createReel);
  }

  function goFollowers() {
    if (!me) return;
    navigate(profileRoutes.followers(me));
  }

  function goFollowing() {
    if (!me) return;
    navigate(profileRoutes.following(me));
  }

  return {
    me,
    isLoading,
    isError,
    refetch,
    tab,
    selectTab,
    reels,
    reelsLoading: reelsLoading && !mineReels,
    reelsError,
    refetchReels,
    canLoadMoreReels,
    loadingMoreReels,
    loadMoreReelsRef,
    posts,
    postsLoading,
    postsError,
    refetchPosts,
    saved,
    savedLoading,
    savedError,
    refetchSaved,
    handleShare,
    goEdit,
    goCreateReel,
    goFollowers,
    goFollowing,
  };
}
