import { supportPhoneFromSettings, waMeHref } from '@/features/support';

import { useGetPublicSystemSettingsQuery } from '@/shared/api/systemSettingsApi';
import { BrandMark } from '@/shared/layout/BrandMark';
import { cn } from '@/shared/lib/cn';

import { LiveBannerFrame } from './LiveBannerFrame';

type LiveAdvertiseStripProps = {
  className?: string | undefined;
};

/**
 * House “Advertise With Us” — same height/full-width frame as the paid strip.
 * Whole banner opens WhatsApp / tel when support phone is configured.
 */
export function LiveAdvertiseStrip({ className }: LiveAdvertiseStripProps) {
  const { data: settings } = useGetPublicSystemSettingsQuery();
  const phone = supportPhoneFromSettings(settings);
  const waHref = phone ? waMeHref(phone, 'Hi Tapeya, I want to advertise on a live stream.') : '';
  const href = waHref || (phone ? `tel:${phone.replace(/\s+/g, '')}` : '');

  const face = (
    <div className="from-brand-deep to-brand flex h-full w-full items-center gap-3 bg-linear-to-r px-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-field bg-white/15">
        <BrandMark variant="dark" className="h-6 w-auto" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-2xs font-bold text-white">Advertise With Us</span>
        {phone ? <span className="mt-0.5 block truncate font-mono text-3xs text-white/80">{phone}</span> : null}
      </span>
    </div>
  );

  return (
    <aside aria-label="Advertise With Us" className={cn('border-border-subtle bg-surface w-full border-b', className)}>
      <LiveBannerFrame>
        {href ? (
          <a
            href={href}
            target={waHref ? '_blank' : undefined}
            rel={waHref ? 'noreferrer' : undefined}
            className="absolute inset-0 transition-opacity active:opacity-90"
          >
            {face}
          </a>
        ) : (
          <div className="absolute inset-0">{face}</div>
        )}
      </LiveBannerFrame>
    </aside>
  );
}
