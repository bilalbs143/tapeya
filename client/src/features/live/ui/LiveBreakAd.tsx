import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

import { SponsoredLabel } from '@/features/ads';
import { enqueueAdEvent } from '@/features/ads/lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '@/features/ads/lib/adMetricsSession';
import { buildAdEvent } from '@/features/ads/lib/buildAdEvent';

import { cn } from '@/shared/lib/cn';
import { SpeakerIcon } from '@/shared/ui/icons';

import { type LiveAdTake, resolveBreakPlayback } from '../model/liveAdTake';

type LiveBreakAdProps = {
  take: LiveAdTake;
  className?: string | undefined;
};

const SURFACE = 'live_break' as const;
const VIEW_MIN_WATCHED_MS = 3000;
const VIEW_MIN_COMPLETION = 0.25;

function canPlayNativeHls(video: HTMLVideoElement): boolean {
  return Boolean(video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL'));
}

/**
 * Full-bleed mid-roll wall over the live player — video or image hold.
 * Viewers cannot skip; the wall stays until the operator ends the take.
 * CTA is intentionally omitted (product); click metrics for breaks stay zero.
 */
export function LiveBreakAd({ take, className }: LiveBreakAdProps) {
  const { sponsorship, creative, brandName } = take;
  const takeId = take.id;
  const title = sponsorship.title?.trim() || brandName || creative?.body || 'Sponsored';
  const playback = resolveBreakPlayback(creative);
  const playbackUrl = playback?.url ?? null;
  const playbackMode = playback?.mode ?? null;
  const stillUrl = creative?.posterUrl || creative?.imageUrl || take.brandLogoUrl;
  const isVideo = Boolean(playbackUrl && playbackMode);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const completedRef = useRef(false);
  // Video assumes muted until unmuted play succeeds (avoids flashing Mute before autoplay settles).
  const [mutedByPolicy, setMutedByPolicy] = useState(isVideo);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (hasTrackedAdMetric(SURFACE, sponsorship.creativeId, 'impression', takeId)) return;
    markAdMetric(SURFACE, sponsorship.creativeId, 'impression', takeId);
    enqueueAdEvent(
      buildAdEvent(sponsorship, SURFACE, 'impression', {
        takeId,
        meta: { mode: 'break', creative_type: creative?.type ?? null },
      })
    );
  }, [creative?.type, sponsorship, takeId]);

  const destroyPlayer = useCallback(() => {
    hlsRef.current?.destroy();
    hlsRef.current = null;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }, []);

  useEffect(() => {
    if (!playbackUrl || !playbackMode || failed) return undefined;

    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video) return;

      destroyPlayer();

      // Prefer unmuted when the viewer already engaged the page; fall back for autoplay policy.
      const tryPlay = () => {
        video.muted = false;
        void video
          .play()
          .then(() => {
            if (!cancelled) setMutedByPolicy(false);
          })
          .catch(() => {
            video.muted = true;
            if (!cancelled) setMutedByPolicy(true);
            void video.play().catch(() => {
              if (!cancelled) setFailed(true);
            });
          });
      };

      if (playbackMode === 'progressive') {
        video.src = playbackUrl;
        tryPlay();
        return;
      }

      if (canPlayNativeHls(video)) {
        video.src = playbackUrl;
        tryPlay();
        return;
      }

      if (!Hls.isSupported()) {
        setFailed(true);
        return;
      }

      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => tryPlay());
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setFailed(true);
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      destroyPlayer();
    };
  }, [destroyPlayer, failed, playbackMode, playbackUrl]);

  function playbackProgress() {
    const video = videoRef.current;
    if (!video) return { watchedMs: 0, completionRate: 0 };
    const watchedMs = (video.currentTime || 0) * 1000;
    const { duration } = video;
    const completionRate = Number.isFinite(duration) && duration > 0 ? Math.min(1, video.currentTime / duration) : 0;
    return { watchedMs, completionRate };
  }

  useEffect(() => {
    if (!isVideo || failed) return undefined;
    const creativeId = sponsorship.creativeId;
    if (hasTrackedAdMetric(SURFACE, creativeId, 'view', takeId)) return undefined;

    const el = videoRef.current;
    if (!el) return undefined;

    function maybeView() {
      if (hasTrackedAdMetric(SURFACE, creativeId, 'view', takeId)) return;
      const { watchedMs, completionRate } = playbackProgress();
      if (watchedMs < VIEW_MIN_WATCHED_MS && completionRate < VIEW_MIN_COMPLETION) return;

      markAdMetric(SURFACE, creativeId, 'view', takeId);
      enqueueAdEvent(
        buildAdEvent(sponsorship, SURFACE, 'view', {
          takeId,
          watchedMs,
          completionRate,
          meta: { mode: 'break' },
        })
      );
    }

    el.addEventListener('timeupdate', maybeView);
    return () => el.removeEventListener('timeupdate', maybeView);
  }, [failed, isVideo, playbackUrl, sponsorship, takeId]);

  function handleEnded() {
    if (!completedRef.current) {
      completedRef.current = true;
      if (!hasTrackedAdMetric(SURFACE, sponsorship.creativeId, 'complete', takeId)) {
        markAdMetric(SURFACE, sponsorship.creativeId, 'complete', takeId);
        enqueueAdEvent(
          buildAdEvent(sponsorship, SURFACE, 'complete', {
            takeId,
            watchedMs: playbackProgress().watchedMs,
            completionRate: 1,
            meta: { mode: 'break' },
          })
        );
      }
    }
    // Loop until the operator ends the take — viewers cannot dismiss.
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }

  function unmute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setMutedByPolicy(false);
    void video.play().catch(() => undefined);
  }

  function mute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    setMutedByPolicy(true);
  }

  return (
    <div
      role="region"
      aria-label={`${sponsorship.disclosureLabel}: ${title}`}
      className={cn('pointer-events-auto absolute inset-0 z-40 overflow-hidden bg-black', className)}
    >
      {isVideo && !failed ? (
        // Creative mid-rolls rarely ship captions.
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-contain"
          playsInline
          muted={mutedByPolicy}
          poster={stillUrl ?? undefined}
          onEnded={handleEnded}
          onError={() => setFailed(true)}
        />
      ) : stillUrl ? (
        <img src={stillUrl} alt="" className="absolute inset-0 h-full w-full object-contain" draggable={false} />
      ) : (
        <div className="absolute inset-0 grid place-items-center px-6 text-center">
          <p className="text-body-sm font-bold text-white">{title}</p>
        </div>
      )}

      {mutedByPolicy && isVideo && !failed ? (
        <button
          type="button"
          onClick={unmute}
          className="absolute left-1/2 top-1/2 z-10 flex min-h-8 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1.5 text-2xs font-semibold text-white backdrop-blur-md transition-transform active:scale-95"
        >
          <SpeakerIcon muted size="xs" className="shrink-0" />
          Tap for Sound
        </button>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 bg-linear-to-b from-black/55 to-transparent px-3 pt-2.5 pb-8">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2">
          <SponsoredLabel label={sponsorship.disclosureLabel} tone="reel" />
          {isVideo && !failed && !mutedByPolicy ? (
            <button
              type="button"
              onClick={mute}
              className="inline-flex items-center gap-1 rounded-field border border-white/20 bg-black/55 px-2 py-1 text-2xs font-bold text-white backdrop-blur-sm"
            >
              <SpeakerIcon size="xs" className="shrink-0" />
              Mute
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
