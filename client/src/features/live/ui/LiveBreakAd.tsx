import { useMemo } from 'react';

import {
  AdVideoWall,
  resolveAdVideoPlayback,
  SponsoredLabel,
  useAdVideoPlayer,
  useAdWallMetrics,
} from '@/features/ads';

import { SpeakerIcon } from '@/shared/ui/icons';

import type { LiveAdTake } from '../model/liveAdTake';

type LiveBreakAdProps = {
  take: LiveAdTake;
  className?: string | undefined;
};

const SURFACE = 'live_break' as const;

/**
 * Full-bleed mid-roll wall over the live player — video or image hold.
 * Viewers cannot skip; the wall stays until the operator ends the take.
 * CTA is intentionally omitted (product); click metrics for breaks stay zero.
 */
export function LiveBreakAd({ take, className }: LiveBreakAdProps) {
  const { sponsorship, creative, brandName } = take;
  const takeId = take.id;
  const title = sponsorship.title?.trim() || brandName || creative?.body || 'Sponsored';
  const playback = useMemo(() => resolveAdVideoPlayback(creative), [creative]);
  const playbackUrl = playback?.url ?? null;
  const playbackMode = playback?.mode ?? null;
  const stillUrl = creative?.posterUrl || creative?.imageUrl || take.brandLogoUrl;
  const isVideo = Boolean(playbackUrl && playbackMode);

  const player = useAdVideoPlayer({ url: playbackUrl, mode: playbackMode, preferUnmuted: true });
  const baseMeta = useMemo(
    () => ({ mode: 'break', creative_type: creative?.type ?? null }),
    [creative?.type]
  );
  const metrics = useAdWallMetrics({
    sponsorship,
    surface: SURFACE,
    takeId,
    baseMeta,
    isVideo,
    failed: player.failed,
    playbackMode,
    videoRef: player.videoRef,
  });

  function handlePlaying() {
    player.markStarted();
    metrics.onPlaying();
  }

  function handleEnded() {
    metrics.trackComplete();
    // Loop until the operator ends the take — viewers cannot dismiss.
    player.replay();
  }

  function handleError() {
    metrics.trackFailed();
    player.setFailed(true);
  }

  return (
    <AdVideoWall
      videoRef={player.videoRef}
      isVideo={isVideo}
      failed={player.failed}
      hasStarted={player.hasStarted}
      muted={player.mutedByPolicy}
      stillUrl={stillUrl}
      title={title}
      disclosureLabel={sponsorship.disclosureLabel}
      onPlaying={handlePlaying}
      onEnded={handleEnded}
      onError={handleError}
      className={className}
    >
      {player.mutedByPolicy && isVideo && !player.failed && player.hasStarted ? (
        <button
          type="button"
          onClick={player.unmute}
          className="absolute left-1/2 top-1/2 z-10 flex min-h-8 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1.5 text-2xs font-semibold text-white backdrop-blur-md transition-transform active:scale-95"
        >
          <SpeakerIcon muted size="xs" className="shrink-0" />
          Tap for Sound
        </button>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 bg-linear-to-b from-black/55 to-transparent px-3 pt-2.5 pb-8">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2">
          <SponsoredLabel label={sponsorship.disclosureLabel} tone="reel" />
          {isVideo && !player.failed && !player.mutedByPolicy && player.hasStarted ? (
            <button
              type="button"
              onClick={player.mute}
              className="inline-flex items-center gap-1 rounded-field border border-white/20 bg-black/55 px-2 py-1 text-2xs font-bold text-white backdrop-blur-sm"
            >
              <SpeakerIcon size="xs" className="shrink-0" />
              Mute
            </button>
          ) : null}
        </div>
      </div>
    </AdVideoWall>
  );
}
