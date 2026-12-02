import type { ElementType, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { ChevronRightIcon } from '@/shared/ui/icons';

type SectionHeadingProps = {
  /** Heading level — `h2` for page sections (default), `h3` inside a section. */
  as?: ElementType | undefined;
  children: ReactNode;
  /** Optional trailing action, usually `<Button variant="tertiary" size="sm" asChild><Link>View More</Link></Button>`. */
  action?: ReactNode;
  className?: string | undefined;
};

/**
 * Page section title — docs/APP_UI_KIT.md §2.4. Title Case, `type-section`, fixed 36px row so
 * sections line up with or without an action. Owns its spacing: 36px row + `mb-1` = 12px from title text to
 * content, so parents must not add a `gap` between the heading and what it labels. For group labels inside a card or form use `SectionLabel`.
 */
export function SectionHeading({ as: Comp = 'h2', children, action, className }: SectionHeadingProps) {
  return (
    <div className={cn('mb-1 flex min-h-9 items-center gap-3', className)}>
      <Comp className="type-section text-ink min-w-0 flex-1 truncate">{children}</Comp>
      {action ? <div className="-mr-2 flex shrink-0 items-center">{action}</div> : null}
    </div>
  );
}

type SectionMoreProps = {
  /** Route to open. Pass `onClick` instead for in-page actions. */
  to?: string | undefined;
  onClick?: (() => void) | undefined;
  children?: ReactNode;
  className?: string | undefined;
};

/** The "View More" action for `SectionHeading` — tertiary button with a chevron (36px row). */
export function SectionMore({ to, onClick, children = 'View More', className }: SectionMoreProps) {
  const content = (
    <>
      {children}
      <ChevronRightIcon size="xs" className="-ml-1" />
    </>
  );
  if (to) {
    return (
      <Button asChild variant="tertiary" size="sm" className={cn('gap-1', className)}>
        <Link to={to} onClick={onClick}>
          {content}
        </Link>
      </Button>
    );
  }
  return (
    <Button variant="tertiary" size="sm" className={cn('gap-1', className)} onClick={onClick}>
      {content}
    </Button>
  );
}
