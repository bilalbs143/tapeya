import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';

type LiveBannerFrameProps = {
  children: ReactNode;
  className?: string | undefined;
};

/** Full-width × 70px banner shell — paid overlay strip and house Advertise With Us. */
export function LiveBannerFrame({ children, className }: LiveBannerFrameProps) {
  return <div className={cn('relative block h-[70px] w-full overflow-hidden', className)}>{children}</div>;
}
