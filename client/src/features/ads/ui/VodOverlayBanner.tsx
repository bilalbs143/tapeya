import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';

import { enqueueAdEvent } from '../lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '../lib/adMetricsSession';
import { buildAdEvent } from '../lib/buildAdEvent';
import { openAdCta } from '../lib/openAdCta';
import type { VodAdSlot } from '../model/vodAd';
import { SponsoredLabel } from './SponsoredLabel';

type VodOverlayBannerProps = {
  slot: VodAdSlot;
  className?: string | undefined;
};

/** Companion banner under the player (not over YouTube iframe). */
export function VodOverlayBanner({ slot, className }: VodOverlayBannerProps) {
  const navigate = useNavigate();
  const { sponsorship, creative, brandName, brandLogoUrl } = slot;
  const surface = slot.surface;
  const imageUrl = creative?.imageUrl || brandLogoUrl;
  const title = sponsorship.title?.trim() || brandName || creative?.body?.trim() || 'Offer';
  const cta = sponsorship.cta;

  useEffect(() => {
    if (hasTrackedAdMetric(surface, sponsorship.creativeId, 'impression')) return;
    markAdMetric(surface, sponsorship.creativeId, 'impression');
    enqueueAdEvent(buildAdEvent(sponsorship, surface, 'impression'));
  }, [sponsorship, surface]);

  function handleCta() {
    if (!cta) return;
    if (hasTrackedAdMetric(surface, sponsorship.creativeId, 'click')) return;
    markAdMetric(surface, sponsorship.creativeId, 'click');
    enqueueAdEvent(buildAdEvent(sponsorship, surface, 'click'));
    openAdCta(cta, navigate);
  }

  return (
    <div
      className={cn(
        'flex items-center gap-3 border-t border-[color-mix(in_oklab,var(--color-ink)_12%,transparent)] bg-[color-mix(in_oklab,var(--color-page)_92%,white)] px-3 py-2',
        className
      )}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" className="h-12 w-20 shrink-0 rounded object-cover" />
      ) : brandLogoUrl ? (
        <img src={brandLogoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : null}
      <div className="min-w-0 flex-1">
        <SponsoredLabel className="mb-0.5" />
        <p className="truncate text-sm font-medium text-[var(--color-ink)]">{title}</p>
      </div>
      {cta ? (
        <button
          type="button"
          className="shrink-0 rounded bg-[var(--color-brand)] px-3 py-1.5 text-xs font-semibold text-white"
          onClick={handleCta}
        >
          {cta.label}
        </button>
      ) : null}
    </div>
  );
}
