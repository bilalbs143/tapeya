import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { SponsoredLabel } from '@/features/ads';
import { enqueueAdEvent } from '@/features/ads/lib/adEventQueue';
import { hasTrackedAdMetric, markAdMetric } from '@/features/ads/lib/adMetricsSession';
import { buildAdEvent } from '@/features/ads/lib/buildAdEvent';
import { openAdCta } from '@/features/ads/lib/openAdCta';

import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { CloseIcon, WhatsAppIcon } from '@/shared/ui/icons';

import type { LiveAdTake } from '../model/liveAdTake';

type LiveOverlayAdProps = {
  take: LiveAdTake;
  onDismiss: (takeId: number) => void;
  className?: string | undefined;
};

const SURFACE = 'live_overlay' as const;

/** Corner / L-banner companion over the watch player — local dismiss only. */
export function LiveOverlayAd({ take, onDismiss, className }: LiveOverlayAdProps) {
  const navigate = useNavigate();
  const { sponsorship, creative, brandLogoUrl, brandName } = take;
  const imageUrl = creative?.imageUrl || brandLogoUrl;
  const title = sponsorship.title?.trim() || brandName || creative?.body || 'Sponsored';
  const cta = sponsorship.cta;
  const takeId = take.id;

  let visual = null;
  if (imageUrl) {
    visual = <img src={imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-panel object-cover" draggable={false} />;
  } else if (brandName) {
    visual = (
      <span className="bg-brand/20 text-brand-text grid h-14 w-14 shrink-0 place-items-center rounded-panel font-mono text-3xs font-bold tracking-eyebrow uppercase">
        {brandName.slice(0, 2)}
      </span>
    );
  }

  useEffect(() => {
    if (hasTrackedAdMetric(SURFACE, sponsorship.creativeId, 'impression', takeId)) return;
    markAdMetric(SURFACE, sponsorship.creativeId, 'impression', takeId);
    enqueueAdEvent(
      buildAdEvent(sponsorship, SURFACE, 'impression', {
        takeId,
        meta: { mode: 'overlay' },
      })
    );
  }, [sponsorship, takeId]);

  function handleCta() {
    if (!cta) return;
    if (!hasTrackedAdMetric(SURFACE, sponsorship.creativeId, 'click', takeId)) {
      markAdMetric(SURFACE, sponsorship.creativeId, 'click', takeId);
      enqueueAdEvent(
        buildAdEvent(sponsorship, SURFACE, 'click', {
          takeId,
          meta: { target: 'cta', mode: 'overlay' },
        })
      );
    }
    openAdCta(cta, navigate);
  }

  function handleDismiss() {
    if (!hasTrackedAdMetric(SURFACE, sponsorship.creativeId, 'dismiss', takeId)) {
      markAdMetric(SURFACE, sponsorship.creativeId, 'dismiss', takeId);
      enqueueAdEvent(
        buildAdEvent(sponsorship, SURFACE, 'dismiss', {
          takeId,
          meta: { mode: 'overlay' },
        })
      );
    }
    onDismiss(takeId);
  }

  return (
    <aside
      aria-label={`${sponsorship.disclosureLabel}: ${title}`}
      className={cn(
        'pointer-events-auto absolute inset-x-3 bottom-3 z-30 max-w-88 tab:inset-x-auto tab:right-3',
        className
      )}
    >
      <div className="flex items-stretch gap-2.5 rounded-panel border border-white/15 bg-black/70 p-2 backdrop-blur-md">
        {visual}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-0.5">
          <SponsoredLabel label={sponsorship.disclosureLabel} tone="reel" />
          <p className="truncate text-2xs font-semibold leading-snug text-white">{title}</p>
          {cta ? (
            <button
              type="button"
              onClick={handleCta}
              className={cn(
                'mt-0.5 inline-flex w-fit max-w-full items-center gap-1 truncate rounded-field px-2.5 py-1 text-3xs font-bold text-white transition-colors active:scale-[0.98]',
                cta.type === 'whatsapp' ? 'bg-positive/90 hover:bg-positive' : 'bg-brand hover:bg-brand-hover'
              )}
            >
              {cta.type === 'whatsapp' ? <WhatsAppIcon size="xs" className="shrink-0" /> : null}
              <span className="truncate">{cta.label}</span>
            </button>
          ) : null}
        </div>
        <IconButton label="Dismiss ad" size="sm" variant="media" className="self-start" onClick={handleDismiss}>
          <CloseIcon size="sm" />
        </IconButton>
      </div>
    </aside>
  );
}
