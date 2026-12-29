import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';
import { useFollowUserMutation } from '@/features/explore';
import { confirmDeletePost } from '@/features/feed';

import { userProfilePath } from '@/entities/user';

import { getApiErrorMessage } from '@/shared/api/errors';
import { APP_PATHS } from '@/shared/config/paths';
import { useEntryState } from '@/shared/hooks/useEntryState';
import { useGoBack } from '@/shared/hooks/useGoBack';
import { useListCursor } from '@/shared/hooks/useListCursor';
import { recallEntry, rememberEntry } from '@/shared/lib/entryMemory';
import { shareLink } from '@/shared/native/share';
import { useKeepAwake } from '@/shared/native/useKeepAwake';
import { selectIsAuthenticated, selectUserId } from '@/shared/store/authSlice';
import { useAppSelector } from '@/shared/store/hooks';
import { toast } from '@/shared/ui/toast';

import {
  selectLoadedReelsCursor,
  useDeleteReelMutation,
  useGetReelQuery,
  useGetReelsQuery,
  useGetUserReelsQuery,
  useLikeReelMutation,
  useSaveReelMutation,
  useShareReelMutation,
  useUnlikeReelMutation,
  useUnsaveReelMutation,
} from '../api/reelsApi';
import { useReelPrefetch } from '../lib/useReelPrefetch';
import { useReelsTabLayout } from '../lib/useReelsTabLayout';
import { PROFILE_REELS_PER_PAGE, type Reel, REEL_TAB_META, type ReelTab } from '../model/schemas';
import { buildReelShareUrl } from '../routes';

/**
 * Feed query, scroll/desk navigation, and slide actions for ReelsPage.
 * With `profileId` it plays only that user's reels, in profile order, from the one that was tapped.
 */
export function useReelsPage(profileId: number | null) {
  const { id: idParam } = useParams<{ id?: string }>();
  const focusedId = idParam ? Number(idParam) : null;
  const navigate = useNavigate();
  const goBack = useGoBack(profileId != null ? userProfilePath({ id: profileId }) : APP_PATHS.reels);
  const location = useLocation();
  const desk = useReelsTabLayout();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { data: me } = useMeQuery(undefined, { skip: !isAuthenticated });
  useKeepAwake(true);

  // Your own profile grid is the My Videos list (it includes reels still processing).
  const viewerId = useAppSelector(selectUserId);
  const isOwnProfile = profileId != null && profileId === viewerId;
  const isOtherProfile = profileId != null && !isOwnProfile;

  const [tab, setTab] = useEntryState<ReelTab>('reels-tab', isOwnProfile ? 'mine' : 'explore');
  const [active, setActive] = useState(0);
  const [commentsForId, setCommentsForId] = useState<number | null>(null);
  /** Back to the player: the reel that was showing, until its place in the list is known. */
  const [returnToId, setReturnToId] = useState(() => recallEntry<number>(location.key, 'reel') ?? null);
  const [reportForId, setReportForId] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const loadMoreLock = useRef(false);

  const tabMeta = REEL_TAB_META.find((t) => t.id === tab);
  const feedTab: ReelTab = tabMeta?.requiresAuth && !isAuthenticated ? 'explore' : tab;
  const { cursor, setCursor, restart, refetchOnMountOrArgChange } = useListCursor(
    useAppSelector((state) =>
      selectLoadedReelsCursor(state, isOtherProfile ? { userId: profileId } : { tab: feedTab })
    ),
    // From a profile, carry on from the pages its grid already loaded.
    { resume: profileId != null }
  );
  // Same page size as the profile grid: a different one refetches and replaces the pages it loaded.
  const perPage = profileId != null ? PROFILE_REELS_PER_PAGE : undefined;
  const tabReels = useGetReelsQuery(
    { tab: feedTab, cursor, perPage },
    { skip: isOtherProfile, refetchOnMountOrArgChange }
  );
  const userReels = useGetUserReelsQuery(
    { userId: profileId ?? 0, cursor, perPage },
    { skip: !isOtherProfile, refetchOnMountOrArgChange }
  );
  const { data, isError, isFetching, refetch } = isOtherProfile ? userReels : tabReels;
  const focusedReelId = focusedId != null && Number.isFinite(focusedId) ? focusedId : 0;
  const { data: focusedReel, isLoading: focusedLoading } = useGetReelQuery(focusedReelId, {
    skip: focusedReelId <= 0,
    refetchOnMountOrArgChange,
  });

  const [likeReel] = useLikeReelMutation();
  const [unlikeReel] = useUnlikeReelMutation();
  const [saveReel] = useSaveReelMutation();
  const [unsaveReel] = useUnsaveReelMutation();
  const [shareReel] = useShareReelMutation();
  const [deleteReel] = useDeleteReelMutation();
  const [followUser] = useFollowUserMutation();

  /** Profile only, settled once: the tapped reel is not in the loaded pages, so it plays first. */
  const [focusFirst, setFocusFirst] = useState<boolean | null>(null);
  if (profileId != null && data && !isFetching && focusFirst === null) {
    let index = data.items.findIndex((r) => r.id === returnToId);
    if (index < 0) index = data.items.findIndex((r) => r.id === focusedId);
    setFocusFirst(index < 0);
    setActive(Math.max(0, index));
    setReturnToId(null);
    // Tapped near the end of the loaded pages: have the next one ready.
    if (index >= data.items.length - 4 && data.hasMore && data.nextCursor) setCursor(data.nextCursor);
  }
  /** Profile only: which reel comes first is not known yet. */
  const settling =
    profileId != null && !isError && (focusFirst === null || (focusFirst && !focusedReel && focusedLoading));
  const isLoading = (isOtherProfile ? userReels : tabReels).isLoading || settling;

  const ordered = useMemo(() => {
    const feedItems = data?.items ?? [];
    if (profileId != null) {
      if (settling) return [];
      if (!focusFirst || !focusedReel) return feedItems;
      return [focusedReel, ...feedItems.filter((r) => r.id !== focusedReel.id)];
    }
    if (feedTab !== 'explore' || !focusedId) return feedItems;
    if (focusedReel && !feedItems.some((r) => r.id === focusedReel.id)) {
      return [focusedReel, ...feedItems];
    }
    const hit = feedItems.find((r) => r.id === focusedId);
    if (hit) return [hit, ...feedItems.filter((r) => r.id !== hit.id)];
    return feedItems;
  }, [data?.items, feedTab, focusFirst, focusedId, focusedReel, profileId, settling]);

  if (profileId == null && returnToId != null && data && !isFetching && !focusedLoading) {
    const index = ordered.findIndex((r) => r.id === returnToId);
    setActive(Math.max(0, index));
    setReturnToId(null);
  }

  const current = ordered[active] ?? ordered[0];
  const currentId = current?.id;

  useEffect(() => {
    if (returnToId == null && currentId != null) rememberEntry(location.key, 'reel', currentId);
  }, [currentId, location.key, returnToId]);

  function selectTab(next: ReelTab) {
    const meta = REEL_TAB_META.find((t) => t.id === next);
    if (meta?.requiresAuth && !isAuthenticated) {
      navigate(APP_PATHS.login, {
        state: { returnTo: `${location.pathname}${location.search}` },
      });
      return;
    }
    setTab(next);
    restart();
    setActive(0);
    setCommentsForId(null);
    setReportForId(null);
    scroller.current?.scrollTo?.({ top: 0 });
  }

  const loadMore = useCallback(() => {
    if (loadMoreLock.current || isFetching) return;
    const next = data?.nextCursor;
    if (!data?.hasMore || !next) return;
    loadMoreLock.current = true;
    setCursor(next);
  }, [data?.hasMore, data?.nextCursor, isFetching, setCursor]);

  useEffect(() => {
    if (!isFetching) loadMoreLock.current = false;
  }, [isFetching]);

  /** Prefetch posters + first bytes — active alone first, then upcoming. */
  useReelPrefetch(ordered, active);

  // Load next page near scroll end (~2 viewports) so prefetch/player window stay fed.
  useEffect(() => {
    const root = scroller.current;
    if (!root || desk) return undefined;

    function onScroll() {
      const el = scroller.current;
      if (!el) return;
      const { scrollTop, clientHeight, scrollHeight } = el;
      if (scrollHeight - scrollTop - clientHeight < clientHeight * 2) {
        loadMore();
      }
    }

    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, [desk, loadMore, ordered.length]);

  // Desk / fast snap: load when active index is near list end (may skip scroll threshold).
  const maybeLoadMoreNearEnd = useCallback(
    (index: number) => {
      if (index >= ordered.length - 4) loadMore();
    },
    [loadMore, ordered.length]
  );

  // Phone: land on the tapped reel (profile) or the one Back returns to, before the first paint.
  const scrollToActive = useEffectEvent(() => {
    const el = scroller.current;
    if (el) el.scrollTop = active * el.clientHeight;
  });
  useLayoutEffect(() => {
    if (returnToId == null) scrollToActive();
  }, [focusFirst, returnToId]);

  useEffect(() => {
    const root = scroller.current;
    if (!root || desk) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const next = Number((entry.target as HTMLElement).dataset.index);
            setActive(next);
            maybeLoadMoreNearEnd(next);
          }
        }
      },
      { root, threshold: 0.6 }
    );
    for (const child of root.children) io.observe(child);
    return () => io.disconnect();
  }, [ordered, feedTab, desk, maybeLoadMoreNearEnd]);

  const skip = useCallback(
    (dir: number) => {
      setCommentsForId(null);
      setReportForId(null);
      const next = active + dir;
      if (next < 0 || next >= ordered.length) return;
      scroller.current?.children[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActive(next);
      maybeLoadMoreNearEnd(next);
    },
    [active, maybeLoadMoreNearEnd, ordered]
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      const el = e.target;
      if (el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        skip(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        skip(-1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [skip]);

  async function toggleLike(reel: Reel) {
    try {
      if (reel.liked) await unlikeReel(reel.id).unwrap();
      else await likeReel(reel.id).unwrap();
    } catch {
      toast({ title: 'Could Not Update Like', tone: 'error' });
    }
  }

  async function toggleSave(reel: Reel) {
    try {
      if (reel.saved) await unsaveReel(reel.id).unwrap();
      else await saveReel(reel.id).unwrap();
    } catch {
      toast({ title: 'Could Not Update Save', tone: 'error' });
    }
  }

  async function share(reel: Reel) {
    // URL only — HTTPS deep link (Capacitor origin is unusable for shares).
    const channel = await shareLink({ url: buildReelShareUrl(reel.id) });
    if (channel === 'copied') toast({ title: 'Link Copied', tone: 'success' });
    if (channel === 'cancelled' || !isAuthenticated) return;
    try {
      await shareReel({ id: reel.id, channel }).unwrap();
    } catch {
      /* share sheet already succeeded — count bump is best-effort */
    }
  }

  async function follow(reel: Reel) {
    const authorId = reel.author.id;
    if (reel.author.following || authorId == null) return;
    try {
      await followUser(authorId).unwrap();
    } catch (err) {
      toast({ title: getApiErrorMessage(err, 'Could not update follow.'), tone: 'error' });
    }
  }

  function isOwn(reel: Reel) {
    return me != null && reel.author.id != null && me.id === reel.author.id;
  }

  async function deleteOwn(reel: Reel) {
    if (!(await confirmDeletePost('reel'))) return;

    const idx = ordered.findIndex((r) => r.id === reel.id);
    const nextActive = Math.min(idx < 0 ? active : idx, Math.max(0, ordered.length - 2));
    try {
      await deleteReel(reel.author.id != null ? { id: reel.id, authorId: reel.author.id } : reel.id).unwrap();
      toast({ title: 'Reel Deleted', tone: 'success' });
      setCommentsForId(null);
      setReportForId(null);
      setActive(nextActive);
      if (profileId != null) {
        setFocusFirst(false);
      } else if (focusedId === reel.id) {
        navigate(APP_PATHS.reels, { replace: true });
      }
    } catch (err) {
      toast({ title: getApiErrorMessage(err, 'Could not delete reel.'), tone: 'error' });
    }
  }

  const slideHandlers = (reel: Reel) => ({
    onLike: () => void toggleLike(reel),
    onFollow: () => void follow(reel),
    onComments: () => setCommentsForId(reel.id),
    onReport: () => setReportForId(reel.id),
    ...(isOwn(reel) ? { onDelete: () => void deleteOwn(reel) } : {}),
    onSave: () => void toggleSave(reel),
    onShare: () => void share(reel),
  });

  return {
    desk,
    feedTab,
    selectTab,
    onBack: profileId != null ? goBack : undefined,
    ordered,
    current,
    active,
    commentsForId,
    setCommentsForId,
    reportForId,
    setReportForId,
    scroller,
    isLoading,
    isError,
    refetch,
    skip,
    isOwn,
    slideHandlers,
  };
}
