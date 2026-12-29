import { type RefObject, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { recallEntry, rememberEntry } from '@/shared/lib/entryMemory';

/** Stop waiting for content once nothing has changed size for this long. */
const SETTLE_MS = 5000;
const DRAG_EVENTS = ['wheel', 'touchmove'] as const;

type UseScrollMemoryOptions = {
  /** One per scroller on the screen. */
  name: string;
  scrollerRef: RefObject<HTMLElement | null>;
  contentRef: RefObject<HTMLElement | null>;
};

/**
 * Scroll offset per history entry: Back lands where the user left, a new screen starts at the top.
 * Content can still be growing on return (images, rails, next pages), so the offset is applied again on
 * each resize until it settles or something else scrolls. Reaching the offset once is not enough: a rail
 * above it may still load and push the content down.
 *
 * Offsets are saved on scroll, never in the effect cleanup: by then React has removed the old screen and
 * the scroller is already clamped to what is left. The listener is swapped in that same commit, so the
 * clamp's own scroll event is not saved over the old entry either.
 */
export function useScrollMemory({ name, scrollerRef, contentRef }: UseScrollMemoryOptions): void {
  const { key, pathname, search } = useLocation();
  const route = `${pathname}${search}`;
  const lastRoute = useRef<string | null>(null);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;

    // Same screen under a new key (hash or state change): stay put.
    const stay = lastRoute.current === route;
    lastRoute.current = route;
    const target = recallEntry<number>(key, name) ?? (stay ? scroller.scrollTop : 0);
    let restoring = target > 0;
    let arrived = false;
    const apply = () => {
      scroller.scrollTop = target;
      arrived = Math.abs(scroller.scrollTop - target) <= 1;
    };
    apply();

    let timer = 0;
    const settle = () => {
      restoring = false;
      window.clearTimeout(timer);
      observer.disconnect();
    };
    const observer = new ResizeObserver(() => {
      if (!restoring) return;
      apply();
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
    });
    const onScroll = () => {
      if (restoring) {
        // Not there yet, or clamped by content that shrank: keep the saved offset. A leftover event can
        // also arrive after the content grew but before the resize does, so being reachable is not enough.
        const clamped = scroller.scrollHeight - scroller.clientHeight < target - 1;
        if (!arrived || clamped || Math.abs(scroller.scrollTop - target) <= 1) return;
        settle(); // Something else scrolled away.
      }
      rememberEntry(key, name, scroller.scrollTop);
    };
    // Scrolling a list that is still too short: the user has moved on. A plain tap does not count.
    const onDrag = () => {
      if (restoring && !arrived) settle();
    };

    if (restoring && contentRef.current) {
      observer.observe(contentRef.current);
      timer = window.setTimeout(settle, SETTLE_MS);
    }
    scroller.addEventListener('scroll', onScroll, { passive: true });
    for (const type of DRAG_EVENTS) scroller.addEventListener(type, onDrag, { passive: true });

    return () => {
      settle();
      scroller.removeEventListener('scroll', onScroll);
      for (const type of DRAG_EVENTS) scroller.removeEventListener(type, onDrag);
    };
  }, [contentRef, key, name, route, scrollerRef]);
}
