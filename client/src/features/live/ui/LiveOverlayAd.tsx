import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  AD_BANNER_LANDSCAPE_MAX_WIDTH_PX,
  AdBannerFace,
  AdBannerFrame,
  type PostSponsorship,
} from '@/features/ads';
import { enqueueAdEvent } from '@/features/ads/lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '@/features/ads/lib/adMetricsSession';
import { buildAdEvent } from '@/features/ads/lib/buildAdEvent';
import { openAdCta } from '@/features/ads/lib/openAdCta';

import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { CloseIcon } from '@/shared/ui/icons';

import type { LiveAdTake } from '../model/liveAdTake';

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

  const face = <AdBannerFace imageUrl={imageUrl} isLogoFallback={isLogoFallback} title={title} brandName={brandName} />;

  const banner = (
    <AdBannerFrame
      disclosureLabel={sponsorship.disclosureLabel}
      className={cn(landscape && 'pointer-events-auto mx-auto')}
      style={landscape ? { maxWidth: AD_BANNER_LANDSCAPE_MAX_WIDTH_PX } : undefined}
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
        className="absolute top-1 right-1 z-10 h-7 w-7"
        onClick={(e) => {
          e.stopPropagation();
          handleDismiss();
        }}
      >
        <CloseIcon size="2xs" />
      </IconButton>
    </AdBannerFrame>
  );

  if (landscape) {
    return (
      <aside aria-label={title} className={cn('pointer-events-none absolute inset-x-0 top-0 z-30 w-full', className)}>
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
