import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';

import { ICON_SIZE_PX, type IconSize } from './Icon.types';

export function DrawerIcon({
  children,
  className,
  size = 'md',
  strokeWidth = 1.9,
}: {
  children: ReactNode;
  size?: IconSize | undefined;
  className?: string | undefined;
  strokeWidth?: number | undefined;
}) {
  return (
    <svg
      width={ICON_SIZE_PX[size]}
      height={ICON_SIZE_PX[size]}
      viewBox="0 0 24 24"
      className={cn('shrink-0', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}
