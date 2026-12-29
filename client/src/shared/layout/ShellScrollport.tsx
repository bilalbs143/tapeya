import { type ReactNode, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { useKeyboardInset } from '@/shared/native/useKeyboardInset';

import { isPullToRefreshPath } from './pullToRefresh';
import { PullToRefreshIndicator } from './PullToRefreshIndicator';
import { useKeepFocusedFieldVisible } from './useKeepFocusedFieldVisible';
import { usePullToRefresh } from './usePullToRefresh';
import { useScrollMemory } from './useScrollMemory';

if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}

type ShellScrollportProps = {
  children: ReactNode;
  className?: string | undefined;
  /**
   * Cap the column to the shell slot (`h-full`) so nested `PageDock` / fixed-frame pages
   * can scroll inside. Default `min-h-full` lets document-scroll pages grow the shell.
   */
  fill?: boolean | undefined;
};

/** Main shell scroller — new screens start at the top, Back restores the offset (window does not scroll). */
export function ShellScrollport({ children, className, fill = false }: ShellScrollportProps) {
  const { pathname } = useLocation();
  const keyboardInset = useKeyboardInset();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Document scroll only — when `fill`, PageDock owns the scroller + PTR.
  const ptrEnabled = !fill && isPullToRefreshPath(pathname) && keyboardInset <= 0;
  const { pull, refreshing } = usePullToRefresh({
    scrollerRef,
    contentRef,
    enabled: ptrEnabled,
  });

  useScrollMemory({ name: 'shell-scroll', scrollerRef, contentRef });

  // Focus + keyboard-height reveal. Docked/fill frames: PageDock owns the scroller and
  // `ensureShellFocusedFieldVisible` skips footer composers, so no inset re-check here.
  useKeepFocusedFieldVisible({ onInsetChange: !fill });

  return (
    <div ref={scrollerRef} data-shell-scrollport className={cn('relative', className)}>
      {ptrEnabled ? <PullToRefreshIndicator pull={pull} refreshing={refreshing} /> : null}
      {/* Flex stays on the inner wrapper — sticky ScreenBar breaks if the overflow
          scroller itself is `display: flex`. `fill` caps height for PageDock scroll. */}
      <div
        ref={contentRef}
        className={cn('flex w-full flex-col will-change-transform', fill ? 'h-full min-h-0' : 'min-h-full')}
      >
        {children}
      </div>
    </div>
  );
}
