import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';

/** Live overlay / Advertise strip height — single source for frame + landscape chrome offsets. */
export const LIVE_BANNER_HEIGHT_PX = 80;

/**
 * Landscape strip max width — keeps ~6:1 near portrait (~390×80) so one banner creative
 * is not cover-cropped differently across orientations.
 */
export const LIVE_BANNER_LANDSCAPE_MAX_WIDTH_PX = 480;

type LiveBannerFrameProps = {
  children: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
};

/** Full-width × 80px banner shell — paid overlay strip and house Advertise With Us. */
export function LiveBannerFrame({ children, className, style }: LiveBannerFrameProps) {
  return (
    <div
      className={cn('relative block w-full overflow-hidden', className)}
      style={{ height: LIVE_BANNER_HEIGHT_PX, ...style }}
    >
      {children}
    </div>
  );
}
