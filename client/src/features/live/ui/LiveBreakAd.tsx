import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Hls from 'hls.js';

import { SponsoredLabel } from '@/features/ads';
import { enqueueAdEvent } from '@/features/ads/lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '@/features/ads/lib/adMetricsSession';
import { buildAdEvent } from '@/features/ads/lib/buildAdEvent';
import { openAdCta } from '@/features/ads/lib/openAdCta';

import { cn } from '@/shared/lib/cn';
import { SpeakerIcon, WhatsAppIcon } from '@/shared/ui/icons';

import { breakMaxHoldMs, isBreakSkippable, type LiveAdTake, resolveBreakPlayback } from '../model/liveAdTake';

type LiveBreakAdProps = {
  take: LiveAdTake;
  /** Local return-to-live (complete / skip / max-hold) — does not end the take for others. */
  onFinished: (takeId: number) => void;
  className?: string | undefined;
};

const SURFACE = 'live_break' as const;
const VIEW_MIN_WATCHED_MS = 3000;
const VIEW_MIN_COMPLETION = 0.25;

function canPlayNativeHls(video: HTMLVideoElement): boolean {
  return Boolean(video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL'));
}

/** Full-bleed mid-roll wall over the live player — video or image hold. */
export function LiveBreakAd({ take, onFinished, className }: LiveBreakAdProps) {
  const navigate = useNavigate();
  const { sponsorship, creative, brandName } = take;
  const takeId = take.id;
  const title = sponsorship.title?.trim() || brandName || creative?.body || 'Sponsored';
  const cta = sponsorship.cta;
  const skippable = isBreakSkippable(take.presentation);
  const playback = resolveBreakPlayback(creative);
  const playbackUrl = playback?.url ?? null;
  const playbackMode = playback?.mode ?? null;
  const stillUrl = creative?.posterUrl || creative?.imageUrl || take.brandLogoUrl;
  const isVideo = Boolean(playbackUrl && playbackMode);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  const [mutedByPolicy, setMutedByPolicy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  /** Local return-to-live. Only a user skip is a `skip` metric; producer end / max-hold are not. */
  const finishLocal = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinishedRef.current(takeId);
  }, [takeId]);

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

  // Escape hatch for image holds / failed video / missed take.ended. Keyed by take id so
  // cache re-syncs (new object identity) don't restart the clock.
  const maxHoldRef = useRef(breakMaxHoldMs(take.presentation));
  useEffect(() => {
    const timer = window.setTimeout(finishLocal, maxHoldRef.current);
    return () => window.clearTimeout(timer);
  }, [finishLocal]);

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

      const tryPlay = () => {
        void video.play().catch(() => {
          video.muted = true;
          setMutedByPolicy(true);
          void video.play().catch(() => setFailed(true));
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

  useEffect(() => {
    if (!isVideo || !sponsorship || failed) return undefined;
    const creativeId = sponsorship.creativeId;
    if (hasTrackedAdMetric(SURFACE, creativeId, 'view', takeId)) return undefined;

    const el = videoRef.current;
    if (!el) return undefined;

    function maybeView() {
      const video = videoRef.current;
      if (!video) return;
      const watchedMs = (video.currentTime || 0) * 1000;
      const duration = video.duration;
      const completion =
        Number.isFinite(duration) && duration > 0 ? Math.min(1, (video.currentTime || 0) / duration) : 0;
      if (hasTrackedAdMetric(SURFACE, creativeId, 'view', takeId)) return;
      if (watchedMs < VIEW_MIN_WATCHED_MS && completion < VIEW_MIN_COMPLETION) return;

      markAdMetric(SURFACE, creativeId, 'view', takeId);
      enqueueAdEvent(
        buildAdEvent(sponsorship, SURFACE, 'view', {
          takeId,
          watchedMs,
          completionRate: completion,
          meta: { mode: 'break' },
        })
      );
    }

    el.addEventListener('timeupdate', maybeView);
    return () => el.removeEventListener('timeupdate', maybeView);
  }, [failed, isVideo, playbackUrl, sponsorship, takeId]);

  function playbackProgress() {
    const video = videoRef.current;
    if (!video) return { watchedMs: 0, completionRate: 0 };
    const watchedMs = (video.currentTime || 0) * 1000;
    const { duration } = video;
    const completionRate = Number.isFinite(duration) && duration > 0 ? Math.min(1, video.currentTime / duration) : 0;
    return { watchedMs, completionRate };
  }

  function emitOnce(kind: 'complete' | 'skip', extras: { watchedMs: number; completionRate: number }) {
    if (hasTrackedAdMetric(SURFACE, sponsorship.creativeId, kind, takeId)) return;
    markAdMetric(SURFACE, sponsorship.creativeId, kind, takeId);
    enqueueAdEvent(buildAdEvent(sponsorship, SURFACE, kind, { takeId, ...extras, meta: { mode: 'break' } }));
  }

  function handleEnded() {
    emitOnce('complete', { watchedMs: playbackProgress().watchedMs, completionRate: 1 });
    finishLocal();
  }

  function handleSkip() {
    if (!skippable) return;
    emitOnce('skip', playbackProgress());
    finishLocal();
  }

  function handleCta() {
    if (!cta) return;
    if (!hasTrackedAdMetric(SURFACE, sponsorship.creativeId, 'click', takeId)) {
      markAdMetric(SURFACE, sponsorship.creativeId, 'click', takeId);
      enqueueAdEvent(
        buildAdEvent(sponsorship, SURFACE, 'click', {
          takeId,
          meta: { target: 'cta', mode: 'break' },
        })
      );
    }
    openAdCta(cta, navigate);
  }

  function unmute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setMutedByPolicy(false);
    void video.play().catch(() => undefined);
  }

  return (
    <div
      role="region"
      aria-label={`${sponsorship.disclosureLabel}: ${title}`}
      className={cn('pointer-events-auto absolute inset-0 z-40 flex flex-col bg-black', className)}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {isVideo && !failed ? (
          // Creative mid-rolls rarely ship captions.
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-contain"
            playsInline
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

        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 bg-linear-to-b from-black/60 to-transparent px-3 pt-2.5 pb-8">
          <div className="pointer-events-auto flex min-w-0 flex-col gap-1">
            <SponsoredLabel label={sponsorship.disclosureLabel} tone="reel" />
            <p className="truncate text-2xs font-semibold text-white">{title}</p>
          </div>
          {skippable ? (
            <button
              type="button"
              onClick={handleSkip}
              className="pointer-events-auto shrink-0 rounded-field border border-white/20 bg-black/55 px-2.5 py-1 text-2xs font-bold text-white backdrop-blur-sm"
            >
              Skip
            </button>
          ) : null}
        </div>
      </div>

      {cta ? (
        <div className="shrink-0 border-t border-white/10 bg-black/80 px-3 py-2.5 backdrop-blur-md">
          <button
            type="button"
            onClick={handleCta}
            className={cn(
              'inline-flex w-full items-center justify-center gap-1.5 rounded-field px-3 py-2.5 text-2xs font-bold text-white transition-colors active:scale-[0.99]',
              cta.type === 'whatsapp' ? 'bg-positive/90 hover:bg-positive' : 'bg-brand hover:bg-brand-hover'
            )}
          >
            {cta.type === 'whatsapp' ? <WhatsAppIcon size="xs" className="shrink-0" /> : null}
            <span className="truncate">{cta.label}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
