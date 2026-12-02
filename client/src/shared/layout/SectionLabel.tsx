import type { ElementType, ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';

type SectionLabelProps = {
  /** Pass `as="h2"` when the label titles a landmark section. */
  as?: ElementType | undefined;
  children: ReactNode;
  action?: ReactNode;
  className?: string | undefined;
};

/**
 * Overline group label inside a card, form or table — docs/APP_UI_KIT.md §2.4.
 * Page sections use `SectionHeading` instead.
 */
export function SectionLabel({ as: Comp = 'span', children, action, className }: SectionLabelProps) {
  return (
    <div className={cn('flex items-baseline gap-2 pb-2', className)}>
      <Comp className="type-overline text-muted flex-1">{children}</Comp>
      {action}
    </div>
  );
}
