import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';

import { enqueueAdEvent } from '../lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '../lib/adMetricsSession';
import { buildAdEvent } from '../lib/buildAdEvent';
import { openAdCta } from '../lib/openAdCta';
import type { VodAdSlot } from '../model/vodAd';
import { AdBannerFace } from './AdBannerFace';
import { AdBannerFrame } from './AdBannerFrame';

type VodOverlayBannerProps = {
  slot: VodAdSlot;
  className?: string | undefined;
};

/** Companion banner under the player (not over YouTube iframe) — same 80px strip as live. */
export function VodOverlayBanner({ slot, className }: VodOverlayBannerProps) {
  const navigate = useNavigate();
  const { sponsorship, creative, brandName, brandLogoUrl } = slot;
  const surface = slot.surface;
  const creativeImageUrl = creative?.imageUrl?.trim() || null;
  const logoUrl = brandLogoUrl?.trim() || null;
  const imageUrl = creativeImageUrl || logoUrl;
  const isLogoFallback = !creativeImageUrl && Boolean(logoUrl);
  const title = sponsorship.title?.trim() || brandName || creative?.body?.trim() || 'Offer';
  const cta = sponsorship.cta;

  useEffect(() => {
    if (hasTrackedAdMetric(surface, sponsorship.creativeId, 'impression')) return;
    markAdMetric(surface, sponsorship.creativeId, 'impression');
    enqueueAdEvent(buildAdEvent(sponsorship, surface, 'impression'));
  }, [sponsorship, surface]);

  function handleCta() {
    if (!cta) return;
    // Always open CTA — click metric is once-per-session, navigation is not.
    if (!hasTrackedAdMetric(surface, sponsorship.creativeId, 'click')) {
      markAdMetric(surface, sponsorship.creativeId, 'click');
      enqueueAdEvent(buildAdEvent(sponsorship, surface, 'click', { meta: { target: 'cta' } }));
    }
    openAdCta(cta, navigate);
  }

  const face = <AdBannerFace imageUrl={imageUrl} isLogoFallback={isLogoFallback} title={title} brandName={brandName} />;

  return (
    <aside aria-label={title} className={cn('border-border-subtle bg-surface w-full border-t', className)}>
      <AdBannerFrame disclosureLabel={sponsorship.disclosureLabel}>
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
      </AdBannerFrame>
    </aside>
  );
}
