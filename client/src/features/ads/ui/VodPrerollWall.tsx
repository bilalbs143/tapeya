import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Hls from 'hls.js';

import { cn } from '@/shared/lib/cn';

import { enqueueAdEvent } from '../lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '../lib/adMetricsSession';
import { buildAdEvent } from '../lib/buildAdEvent';
import { trackSponsoredClick } from '../lib/trackSponsoredClick';
import {
  markVodPrerollShown,
  resolveVodBreakPlayback,
  VOD_PREROLL_IMAGE_HOLD_MS,
  VOD_PREROLL_MAX_HOLD_MS,
  VOD_PREROLL_SKIP_AFTER_MS,
  type VodAdSlot,
  type VodPrerollFinishReason,
} from '../model/vodAd';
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

function canPlayNativeHls(video: HTMLVideoElement): boolean {
  return Boolean(video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL'));
}

/** Full-bleed VOD break wall (pre-roll or mid-roll). */
export function VodPrerollWall({
  slot,
  onFinished,
  className,
  recordPrerollCooldown = true,
  metricOccurrence,
}: VodPrerollWallProps) {
  const navigate = useNavigate();
  const { sponsorship, creative, brandName } = slot;
  const surface = slot.surface;
  const title = sponsorship.title?.trim() || brandName || creative?.body || 'Sponsored';
  const cta = sponsorship.cta;
  const stillUrl = creative?.posterUrl || creative?.imageUrl || slot.brandLogoUrl;

  const playback = useMemo(
    () => resolveVodBreakPlayback(creative),
    // Stable identity: only rebuild when the media URLs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- creative object identity changes every render
    [creative?.hlsUrl, creative?.videoUrl]
  );
  const isVideo = Boolean(playback?.url);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  const occurrenceRef = useRef(metricOccurrence);

  const [canSkip, setCanSkip] = useState(false);
  const [muted, setMuted] = useState(true);

  function metricOccurrenceKey(): number {
    if (occurrenceRef.current == null) {
      occurrenceRef.current = Date.now();
    }
    return occurrenceRef.current;
  }

  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  function finish(reason: VodPrerollFinishReason) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (recordPrerollCooldown) {
      markVodPrerollShown();
    }
    if (reason === 'skip') {
      enqueueAdEvent(buildAdEvent(sponsorship, surface, 'skip'));
    } else if (reason === 'complete') {
      enqueueAdEvent(buildAdEvent(sponsorship, surface, 'complete'));
    }
    onFinishedRef.current(reason);
  }

  useEffect(() => {
    const occurrence = metricOccurrenceKey();
    if (hasTrackedAdMetric(surface, sponsorship.creativeId, 'impression', undefined, occurrence)) return;
    markAdMetric(surface, sponsorship.creativeId, 'impression', undefined, occurrence);
    enqueueAdEvent(buildAdEvent(sponsorship, surface, 'impression'));
  }, [sponsorship, surface]);

  useEffect(() => {
    const occurrence = metricOccurrenceKey();
    const timer = window.setTimeout(() => {
      if (hasTrackedAdMetric(surface, sponsorship.creativeId, 'view', undefined, occurrence)) return;
      markAdMetric(surface, sponsorship.creativeId, 'view', undefined, occurrence);
      enqueueAdEvent(buildAdEvent(sponsorship, surface, 'view'));
    }, 3_000);
    return () => window.clearTimeout(timer);
  }, [sponsorship, surface]);

  useEffect(() => {
    const skipTimer = window.setTimeout(() => setCanSkip(true), VOD_PREROLL_SKIP_AFTER_MS);
    const holdMs = isVideo ? VOD_PREROLL_MAX_HOLD_MS : VOD_PREROLL_IMAGE_HOLD_MS;
    const holdReason: VodPrerollFinishReason = isVideo ? 'hold' : 'complete';
    const holdTimer = window.setTimeout(() => finish(holdReason), holdMs);
    return () => {
      window.clearTimeout(skipTimer);
      window.clearTimeout(holdTimer);
    };
    // Mount once per wall session — finish uses refs / stable creative ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVideo, sponsorship.creativeId, surface]);

  useEffect(() => {
    if (!isVideo || !playback?.url) return;
    const video = videoRef.current;
    if (!video) return;

    const onEnded = () => finish('complete');
    const onError = () => finish('error');
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);

    const start = () => {
      void video.play().catch(() => finish('error'));
    };

    if (playback.mode === 'hls' && Hls.isSupported()) {
      const hls = new Hls();
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) finish('error');
      });
      hls.loadSource(playback.url);
      hls.attachMedia(video);
      start();
    } else if (playback.mode === 'hls' && canPlayNativeHls(video)) {
      video.src = playback.url;
      start();
    } else {
      video.src = playback.url;
      start();
    }

    return () => {
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- playback memoized by url/mode
  }, [isVideo, playback?.url, playback?.mode, sponsorship.creativeId, surface]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.muted = muted;
  }, [muted]);

  function handleCta() {
    if (!cta) return;
    trackSponsoredClick(sponsorship, surface, navigate);
  }

  return (
    <div className={cn('absolute inset-0 z-20 flex flex-col bg-black text-white', className)}>
      {isVideo ? (
        // eslint-disable-next-line jsx-a11y/media-has-caption -- sponsored ad creative; no caption track
        <video ref={videoRef} className="h-full w-full object-contain" playsInline muted={muted} controls={false} />
      ) : stillUrl ? (
        <img src={stillUrl} alt="" className="h-full w-full object-contain" />
      ) : (
        <div className="flex flex-1 items-center justify-center bg-[linear-gradient(150deg,var(--color-brand-deep),var(--color-page-deep))] px-6 text-center">
          <div>
            <SponsoredLabel className="mb-2" />
            <p className="text-lg font-semibold">{title}</p>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div className="pointer-events-none rounded bg-black/55 px-2 py-1 text-xs">
          <SponsoredLabel />
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {isVideo ? (
            <button
              type="button"
              className="rounded bg-black/55 px-3 py-1.5 text-xs font-semibold text-white"
              onClick={() => setMuted((m) => !m)}
            >
              {muted ? 'Unmute' : 'Mute'}
            </button>
          ) : null}
          {canSkip ? (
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
    </div>
  );
}
