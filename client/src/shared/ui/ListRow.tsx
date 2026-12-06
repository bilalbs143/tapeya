import type { ComponentProps, ElementType, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { ChevronRightIcon } from '@/shared/ui/icons';

export function ListGroup({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('border-border-subtle bg-surface overflow-hidden rounded-card border', className)} {...props} />
  );
}

export type ListRowProps = Omit<ComponentProps<'button'>, 'children' | 'title'> & {
  leading?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  /** Pass for pick lists — adds the brand wash + tick and announces as pressed (button rows). */
  selected?: boolean | undefined;
  chevron?: boolean | undefined;
  /** `danger` for destructive menu rows (title in danger tone). */
  tone?: 'default' | 'danger' | undefined;
  as?: ElementType | undefined;
  /** Route to open — renders a router `Link` row (nav lists, settings menus). */
  to?: string | undefined;
};

export function ListRow({
  leading,
  title,
  subtitle,
  meta,
  trailing,
  selected,
  chevron = false,
  tone = 'default',
  onClick,
  className,
  as,
  to,
  ...props
}: ListRowProps) {
  const element: ElementType = to ? Link : (as ?? (onClick ? 'button' : 'div'));
  const Comp = element as 'button';
  /* `as={Link}` rows need the same interactive styles as onClick rows. */
  const interactive = Boolean(onClick) || Boolean(as) || Boolean(to);

  return (
    <Comp
      type={element === 'button' ? 'button' : undefined}
      {...(to ? { to } : {})}
      onClick={onClick}
      className={cn(
        'border-border-subtle flex min-h-14 w-full items-center gap-3 border-t px-3.5 py-2 text-left first:border-t-0',
        selected && 'bg-brand/12',
        interactive &&
          'hover:bg-surface-raised/80 transition-colors focus-visible:outline-brand focus-visible:outline-2 focus-visible:-outline-offset-2',
        'disabled:pointer-events-none disabled:opacity-40',
        className
      )}
      {...props}
      aria-pressed={element === 'button' && selected !== undefined && !props.role ? selected : props['aria-pressed']}
    >
      {leading ? <span className="shrink-0">{leading}</span> : null}
      <span className="min-w-0 flex-1">
        <span
          className={cn('block truncate text-body-sm font-bold', tone === 'danger' ? 'text-danger-soft' : 'text-ink')}
        >
          {title}
        </span>
        {subtitle ? <span className="type-meta text-dim mt-0.5 block truncate">{subtitle}</span> : null}
      </span>
      {meta ? <span className="type-overline text-dim shrink-0">{meta}</span> : null}
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
      {selected ? (
        <span
          className="bg-brand grid h-5 w-5 shrink-0 place-items-center rounded-full text-2xs font-bold text-white"
          aria-hidden
        >
          ✓
        </span>
      ) : null}
      {chevron && !selected ? <ChevronRightIcon size="xs" className="text-dim shrink-0" /> : null}
    </Comp>
  );
}
