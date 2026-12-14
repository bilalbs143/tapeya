import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';

import { resolveAdVideoPlayback } from '../lib/resolveAdVideoPlayback';
import { trackSponsoredClick } from '../lib/trackSponsoredClick';
import { useAdVideoPlayer } from '../lib/useAdVideoPlayer';
import { useAdWallMetrics } from '../lib/useAdWallMetrics';
import {
  markVodPrerollShown,
  VOD_PREROLL_IMAGE_HOLD_MS,
  VOD_PREROLL_MAX_HOLD_MS,
  VOD_PREROLL_SKIP_AFTER_MS,
  type VodAdSlot,
  type VodPrerollFinishReason,
} from '../model/vodAd';
import { AdVideoWall } from './AdVideoWall';
import { SponsoredLabel } from './SponsoredLabel';

type VodPrerollWallProps = {
  slot: VodAdSlot;
  onFinished: (reason: VodPrerollFinishReason) => void;
  className?: string | undefined;
  /** Pre-roll only — mid-roll breaks skip the shared cooldown key. */
  recordPrerollCooldown?: boolean | undefined;
  /** Distinct airing for impression/view (cue index, mount id). */
  metricOccurrence?: number | undefined;
};

/** Full-bleed VOD break wall (pre-roll or mid-roll). */
export function VodPrerollWall({
  slot,
  onFinished,
  className,
  recordPrerollCooldown = true,
  metricOccurrence = 0,
}: VodPrerollWallProps) {
  const navigate = useNavigate();
  const { sponsorship, creative, brandName } = slot;
  const surface = slot.surface;
  const title = sponsorship.title?.trim() || brandName || creative?.body || 'Sponsored';
  const cta = sponsorship.cta;
  const stillUrl = creative?.posterUrl || creative?.imageUrl || slot.brandLogoUrl;

  const playback = useMemo(() => resolveAdVideoPlayback(creative), [creative]);
  const playbackUrl = playback?.url ?? null;
  const playbackMode = playback?.mode ?? null;
  const isVideo = Boolean(playbackUrl && playbackMode);

  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  const player = useAdVideoPlayer({ url: playbackUrl, mode: playbackMode, preferUnmuted: false });
  const { hasStarted, failed, mutedByPolicy, mute, unmute, markStarted, setFailed, videoRef } = player;
  const baseMeta = useMemo(() => ({ creative_type: creative?.type ?? null }), [creative?.type]);
  const metrics = useAdWallMetrics({
    sponsorship,
    surface,
    occurrence: metricOccurrence,
    baseMeta,
    isVideo,
    failed,
    playbackMode,
    videoRef,
  });
  const { onPlaying, trackSkip, trackComplete, trackFailed } = metrics;

  const [skipUnlocked, setSkipUnlocked] = useState(false);
  // Skip unlocks from first frame — remount resets skipUnlocked via component remount.
  useEffect(() => {
    if (!hasStarted) return undefined;
    const skipTimer = window.setTimeout(() => setSkipUnlocked(true), VOD_PREROLL_SKIP_AFTER_MS);
    return () => window.clearTimeout(skipTimer);
  }, [hasStarted]);

  const finish = useCallback(
    (reason: VodPrerollFinishReason) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      if (recordPrerollCooldown) markVodPrerollShown();
      if (reason === 'skip') trackSkip();
      else if (reason === 'complete') trackComplete();
      else if (reason === 'error') {
        trackFailed();
        setFailed(true);
      }
      onFinishedRef.current(reason);
    },
    [recordPrerollCooldown, setFailed, trackComplete, trackFailed, trackSkip]
  );

  // Image hold / video safety cap from wall mount.
  useEffect(() => {
    const holdMs = isVideo ? VOD_PREROLL_MAX_HOLD_MS : VOD_PREROLL_IMAGE_HOLD_MS;
    const holdReason: VodPrerollFinishReason = isVideo ? 'hold' : 'complete';
    const holdTimer = window.setTimeout(() => finish(holdReason), holdMs);
    return () => window.clearTimeout(holdTimer);
  }, [finish, isVideo]);

  // Propagate player failure into finish('error') once.
  useEffect(() => {
    if (failed && !finishedRef.current) finish('error');
  }, [failed, finish]);

  function handlePlaying() {
    markStarted();
    onPlaying();
  }

  function handleCta() {
    if (!cta) return;
    trackSponsoredClick(sponsorship, surface, navigate);
  }

  return (
    <AdVideoWall
      videoRef={videoRef}
      isVideo={isVideo}
      failed={failed}
      hasStarted={hasStarted || !isVideo}
      muted={mutedByPolicy}
      stillUrl={stillUrl}
      title={title}
      disclosureLabel={sponsorship.disclosureLabel}
      onPlaying={handlePlaying}
      onEnded={() => finish('complete')}
      onError={() => finish('error')}
      className={cn('z-20 flex flex-col text-white', className)}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div className="pointer-events-none rounded bg-black/55 px-2 py-1 text-xs">
          <SponsoredLabel />
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {isVideo && hasStarted ? (
            <button
              type="button"
              className="rounded bg-black/55 px-3 py-1.5 text-xs font-semibold text-white"
              onClick={() => (mutedByPolicy ? unmute() : mute())}
            >
              {mutedByPolicy ? 'Unmute' : 'Mute'}
            </button>
          ) : null}
          {skipUnlocked ? (
            <button
              type="button"
              className="rounded bg-white/90 px-3 py-1.5 text-xs font-semibold text-black"
              onClick={() => finish('skip')}
            >
              Skip
            </button>
          ) : (
            <span className="rounded bg-black/55 px-3 py-1.5 text-xs text-white/80">Skip Soon</span>
          )}
        </div>
      </div>

      {cta ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-4">
          <button
            type="button"
            className="pointer-events-auto rounded bg-[var(--color-brand)] px-5 py-2.5 text-sm font-semibold text-white shadow-lg"
            onClick={handleCta}
          >
            {cta.label}
          </button>
        </div>
      ) : null}
    </AdVideoWall>
  );
}
