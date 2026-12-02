import type { ReactNode } from 'react';

import { SectionHeading } from '@/shared/layout';

type ShopSectionHeaderProps = {
  title: string;
  action?: ReactNode;
  className?: string | undefined;
};

/** Shop rail title — thin wrapper so shop rails share `SectionHeading` (docs/APP_UI_KIT.md §2.4). */
export function ShopSectionHeader({ title, action, className }: ShopSectionHeaderProps) {
  return (
    <SectionHeading action={action} className={className}>
      {title}
    </SectionHeading>
  );
}
