import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import type { PostSponsorship } from '@/features/ads';
import { enqueueAdEvent } from '@/features/ads/lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '@/features/ads/lib/adMetricsSession';
import { buildAdEvent } from '@/features/ads/lib/buildAdEvent';
import { openAdCta } from '@/features/ads/lib/openAdCta';

import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { CloseIcon } from '@/shared/ui/icons';

import type { LiveAdTake } from '../model/liveAdTake';
import { LIVE_BANNER_LANDSCAPE_MAX_WIDTH_PX, LiveBannerFrame } from './LiveBannerFrame';

type LiveOverlayAdProps = {
  take: LiveAdTake;
  onDismiss: (takeId: number) => void;
  className?: string | undefined;
  /**
   * `strip` — portrait full-width banner above chat.
   * `landscape` — flush top of immersive stage, capped width × banner height.
   */
  layout?: 'strip' | 'landscape' | undefined;
  /** Increments on each post-dismiss re-show so impressions are not undercounted. */
  showCount?: number | undefined;
};

const SURFACE = 'live_overlay' as const;
type OverlayTrackType = 'impression' | 'click' | 'dismiss';

function trackOverlay(
  sponsorship: PostSponsorship,
  type: OverlayTrackType,
  takeId: number,
  occurrence: number,
  meta: Record<string, unknown>
) {
  if (hasTrackedAdMetric(SURFACE, sponsorship.creativeId, type, takeId, occurrence)) return;
  markAdMetric(SURFACE, sponsorship.creativeId, type, takeId, occurrence);
  enqueueAdEvent(buildAdEvent(sponsorship, SURFACE, type, { takeId, meta: { ...meta, occurrence } }));
}

/** Live overlay take — portrait strip or landscape top-of-player banner. */
export function LiveOverlayAd({ take, onDismiss, className, layout = 'strip', showCount = 0 }: LiveOverlayAdProps) {
  const navigate = useNavigate();
  const landscape = layout === 'landscape';
  const { sponsorship, creative, brandLogoUrl, brandName } = take;
  const creativeImageUrl = creative?.imageUrl?.trim() || null;
  const logoUrl = brandLogoUrl?.trim() || null;
  const imageUrl = creativeImageUrl || logoUrl;
  const isLogoFallback = !creativeImageUrl && Boolean(logoUrl);
  const title = sponsorship.title?.trim() || brandName || creative?.body?.trim() || 'Offer';
  const cta = sponsorship.cta;
  const takeId = take.id;
  const mode = landscape ? 'landscape' : 'strip';

  useEffect(() => {
    trackOverlay(sponsorship, 'impression', takeId, showCount, { mode });
  }, [sponsorship, takeId, showCount, mode]);

  function handleCta() {
    if (!cta) return;
    trackOverlay(sponsorship, 'click', takeId, showCount, { target: 'cta', mode });
    openAdCta(cta, navigate);
  }

  function handleDismiss() {
    trackOverlay(sponsorship, 'dismiss', takeId, showCount, { mode });
    onDismiss(takeId);
  }

  const face = <BannerFace imageUrl={imageUrl} isLogoFallback={isLogoFallback} title={title} brandName={brandName} />;

  // Landscape: dismiss on the left so it doesn't collide with Exit (top-right).
  const dismissClass = landscape ? 'absolute top-1 left-1 z-10 h-7 w-7' : 'absolute top-1 right-1 z-10 h-7 w-7';

  const banner = (
    <LiveBannerFrame
      className={landscape ? 'mx-auto' : undefined}
      style={landscape ? { maxWidth: LIVE_BANNER_LANDSCAPE_MAX_WIDTH_PX } : undefined}
    >
      {cta ? (
        <button
          type="button"
          onClick={handleCta}
          aria-label={cta.label?.trim() || title}
          className="absolute inset-0 z-0 text-left transition-opacity active:opacity-90"
        >
          {face}
        </button>
      ) : (
        <div className="absolute inset-0">{face}</div>
      )}
      <IconButton
        label="Dismiss ad"
        size="sm"
        variant="media"
        className={dismissClass}
        onClick={(e) => {
          e.stopPropagation();
          handleDismiss();
        }}
      >
        <CloseIcon size="2xs" />
      </IconButton>
    </LiveBannerFrame>
  );

  if (landscape) {
    // Flush to stage top (CSS-rotate maps this to the physical long edge). Width capped for banner ratio.
    return (
      <aside aria-label={title} className={cn('pointer-events-auto absolute inset-x-0 top-0 z-30 w-full', className)}>
        {banner}
      </aside>
    );
  }

  return (
    <aside aria-label={title} className={cn('border-border-subtle bg-surface w-full border-b', className)}>
      {banner}
    </aside>
  );
}

function BannerFace({
  imageUrl,
  isLogoFallback,
  title,
  brandName,
}: {
  imageUrl: string | null;
  isLogoFallback: boolean;
  title: string;
  brandName: string | null;
}) {
  if (imageUrl) {
    return (
      <div className="bg-media-ink flex h-full w-full items-center justify-center">
        {/* Banner creatives cover; square brand logos must contain or they crop to an unreadable band. */}
        <img
          src={imageUrl}
          alt=""
          className={cn('h-full w-full', isLogoFallback ? 'object-contain p-2' : 'object-cover')}
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div className="from-brand-deep to-brand flex h-full w-full items-center justify-center bg-linear-to-r px-10">
      <p className="truncate text-center text-2xs font-bold tracking-wide text-white">
        {title || brandName || 'Offer'}
      </p>
    </div>
  );
}
