import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';
import { useFollowUserMutation } from '@/features/explore';
import { confirmDeletePost } from '@/features/feed';

import { userProfilePath } from '@/entities/user';

import { getApiErrorMessage } from '@/shared/api/errors';
import { APP_PATHS } from '@/shared/config/paths';
import { shareLink } from '@/shared/native/share';
import { useKeepAwake } from '@/shared/native/useKeepAwake';
import { selectIsAuthenticated, selectUserId } from '@/shared/store/authSlice';
import { useAppDispatch, useAppSelector } from '@/shared/store/hooks';
import { toast } from '@/shared/ui/toast';

import {
  patchReelLists,
  reelsApi,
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
  const location = useLocation();
  const dispatch = useAppDispatch();
  const desk = useReelsTabLayout();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { data: me } = useMeQuery(undefined, { skip: !isAuthenticated });
  useKeepAwake(true);

  // Your own profile grid is the My Videos list (it includes reels still processing).
  const viewerId = useAppSelector(selectUserId);
  const isOwnProfile = profileId != null && profileId === viewerId;
  const isOtherProfile = profileId != null && !isOwnProfile;

  const [tab, setTab] = useState<ReelTab>(isOwnProfile ? 'mine' : 'explore');
  // Carry on from the pages the profile grid already loaded; asking for page one again would drop the rest.
  const loadedCursor = useAppSelector((state) => {
    if (profileId == null) return undefined;
    return isOwnProfile
      ? reelsApi.endpoints.getReels.select({ tab: 'mine' })(state).originalArgs?.cursor
      : reelsApi.endpoints.getUserReels.select({ userId: profileId })(state).originalArgs?.cursor;
  });
  const [cursor, setCursor] = useState(loadedCursor);
  const [active, setActive] = useState(0);
  const [commentsForId, setCommentsForId] = useState<number | null>(null);
  const [reportForId, setReportForId] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const loadMoreLock = useRef(false);

  const tabMeta = REEL_TAB_META.find((t) => t.id === tab);
  const feedTab: ReelTab = tabMeta?.requiresAuth && !isAuthenticated ? 'explore' : tab;
  // Same page size as the profile grid: a different one refetches and replaces the pages it loaded.
  const perPage = profileId != null ? PROFILE_REELS_PER_PAGE : undefined;
  const tabReels = useGetReelsQuery({ tab: feedTab, cursor, perPage }, { skip: isOtherProfile });
  const userReels = useGetUserReelsQuery({ userId: profileId ?? 0, cursor, perPage }, { skip: !isOtherProfile });
  const { data, isError, isFetching, refetch } = isOtherProfile ? userReels : tabReels;
  const focusedReelId = focusedId != null && Number.isFinite(focusedId) ? focusedId : 0;
  const { data: focusedReel, isLoading: focusedLoading } = useGetReelQuery(focusedReelId, {
    skip: focusedReelId <= 0,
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
    const index = data.items.findIndex((r) => r.id === focusedId);
    setFocusFirst(index < 0);
    setActive(Math.max(0, index));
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

  const current = ordered[active] ?? ordered[0];

  function selectTab(next: ReelTab) {
    const meta = REEL_TAB_META.find((t) => t.id === next);
    if (meta?.requiresAuth && !isAuthenticated) {
      navigate(APP_PATHS.login, {
        state: { returnTo: `${location.pathname}${location.search}` },
      });
      return;
    }
    setTab(next);
    setCursor(undefined);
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
  }, [data?.hasMore, data?.nextCursor, isFetching]);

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

  // Phone, on a profile: land on the tapped reel before the first paint.
  const scrollToActive = useEffectEvent(() => {
    const el = scroller.current;
    if (el) el.scrollTop = active * el.clientHeight;
  });
  useLayoutEffect(() => {
    if (focusFirst === false) scrollToActive();
  }, [focusFirst]);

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

  function goBack() {
    // Opened from a link: there is no profile behind this screen to go back to.
    if (location.key === 'default' && profileId != null) {
      navigate(userProfilePath({ id: profileId }), { replace: true });
    } else {
      navigate(-1);
    }
  }

  function patchAuthorFollowing(authorId: number, following: boolean) {
    dispatch(
      patchReelLists((draft) => {
        for (const item of draft.items) {
          if (item.author.id === authorId) item.author.following = following;
        }
      })
    );
    if (current) {
      dispatch(
        reelsApi.util.updateQueryData('getReel', current.id, (draft) => {
          if (draft.author.id === authorId) draft.author.following = following;
        })
      );
    }
  }

  async function follow(reel: Reel) {
    const authorId = reel.author.id;
    if (reel.author.following || authorId == null) return;
    patchAuthorFollowing(authorId, true);
    try {
      await followUser(authorId).unwrap();
    } catch (err) {
      patchAuthorFollowing(authorId, false);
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
