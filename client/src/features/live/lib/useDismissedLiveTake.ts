import { useCallback, useEffect, useRef, useState } from 'react';

/** After a manual overlay dismiss, show the same take again if it is still on air. */
export const OVERLAY_DISMISS_RESHOW_MS = 60_000;

/**
 * Local dismiss for live overlay companions only (break takes stay until ops ends them).
 * Overlay reappears after 1 minute while the same take is still on air.
 * `overlayShowCount` increments on each re-show so ad metrics can count a fresh impression.
 */
export function useDismissedLiveTake(overlayTakeId: number | null) {
  const [dismissedTakeId, setDismissedTakeId] = useState<number | null>(null);
  const [showCounts, setShowCounts] = useState<Record<number, number>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOverlayIdRef = useRef<number | null>(overlayTakeId);

  const clearTimer = useCallback(() => {
    if (timerRef.current == null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  // Only drop a pending re-show when a *different* non-null overlay take arrives.
  // A brief null (query blip) must not cancel the cool-down for the same take.
  useEffect(() => {
    const prev = prevOverlayIdRef.current;
    prevOverlayIdRef.current = overlayTakeId;

    if (overlayTakeId != null && prev != null && overlayTakeId !== prev) {
      clearTimer();
    }
  }, [overlayTakeId, clearTimer]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const dismissTake = useCallback(
    (takeId: number) => {
      setDismissedTakeId(takeId);
      clearTimer();
      if (takeId !== overlayTakeId) return;

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setDismissedTakeId((current) => (current === takeId ? null : current));
        setShowCounts((counts) => ({ ...counts, [takeId]: (counts[takeId] ?? 0) + 1 }));
      }, OVERLAY_DISMISS_RESHOW_MS);
    },
    [clearTimer, overlayTakeId]
  );

  const overlayShowCount = overlayTakeId != null ? (showCounts[overlayTakeId] ?? 0) : 0;

  return { dismissedTakeId, dismissTake, overlayShowCount };
}
