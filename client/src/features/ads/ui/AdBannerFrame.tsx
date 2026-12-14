import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';

import { SponsoredLabel } from './SponsoredLabel';

/** Live/VOD overlay strip height — single source for frame + chrome offsets. */
export const AD_BANNER_HEIGHT_PX = 80;

/**
 * Landscape strip max width — ~5:1 near portrait (~390×80) so one banner creative
 * is not cover-cropped differently across orientations.
 */
export const AD_BANNER_LANDSCAPE_MAX_WIDTH_PX = 400;

type AdBannerFrameProps = {
  children: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /**
   * Paid placements only — renders a top-left Sponsored chip.
   * Omit for house Advertise With Us.
   */
  disclosureLabel?: string | undefined;
};

/** Full-width × 80px banner shell — paid overlay strip and house Advertise With Us. */
export function AdBannerFrame({ children, className, style, disclosureLabel }: AdBannerFrameProps) {
  return (
    <div
      className={cn('relative block w-full overflow-hidden', className)}
      style={{ height: AD_BANNER_HEIGHT_PX, ...style }}
    >
      {children}
      {disclosureLabel ? (
        <div className="pointer-events-none absolute top-1 left-1 z-10 flex rounded-chip bg-black/55 p-1">
          <SponsoredLabel label={disclosureLabel} tone="reel" className="text-4xs leading-none" />
        </div>
      ) : null}
    </div>
  );
}
