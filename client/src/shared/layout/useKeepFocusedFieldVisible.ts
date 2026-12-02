import { useEffect } from 'react';

import { useKeyboardInset } from '@/shared/native/useKeyboardInset';

import { ensureShellFocusedFieldVisible } from './ensureShellFocusedFieldVisible';

/** Keyboard animation often finishes after the first inset paint — check again. */
const SETTLE_MS = 120;

function revealSoon(): () => void {
  let timer = 0;
  const raf = requestAnimationFrame(() => {
    ensureShellFocusedFieldVisible();
    timer = window.setTimeout(() => ensureShellFocusedFieldVisible(), SETTLE_MS);
  });
  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
  };
}

/**
 * Keep the focused field in view inside its `[data-page-scroll]` / shell scrollport —
 * minimal `scrollBy`, only when the field is clipped. Shared by `ShellScrollport`
 * (app pages) and `AuthShell` (guest routes outside AppShell).
 *
 * @param onInsetChange also re-check when the keyboard height changes (off for
 *   fixed-frame shells where PageDock owns the scroller).
 */
export function useKeepFocusedFieldVisible({ onInsetChange = true }: { onInsetChange?: boolean } = {}): void {
  const keyboardInset = useKeyboardInset();

  useEffect(() => {
    let cancel = () => {};
    const schedule = () => {
      cancel();
      cancel = revealSoon();
    };
    document.addEventListener('focusin', schedule);
    return () => {
      cancel();
      document.removeEventListener('focusin', schedule);
    };
  }, []);

  useEffect(() => {
    if (!onInsetChange || keyboardInset <= 0) return;
    return revealSoon();
  }, [keyboardInset, onInsetChange]);
}
