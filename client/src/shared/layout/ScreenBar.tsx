import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';
import { ChevronLeftIcon } from '@/shared/ui/icons';
import { SlidingText } from '@/shared/ui/SlidingText';

import { scrollShellToTop } from './shellScroll';

type ScreenBarProps = {
  title: string;
  /** Always pass a non-empty line — keeps header height stable across pages. */
  subtitle: string;
  onBack: () => void;
  action?: ReactNode;
  /** Tab strip / filter row that must stick to the title row as one unit. */
  below?: ReactNode;
  /** When the title is clipped (e.g. Share/Rotate in the action slot), slide to reveal it. */
  slideTitle?: boolean | undefined;
  /**
   * Prefer `PageDock` for pinned chrome. Default off — only use sticky when the bar
   * must pin inside a non-PageDock scroll column (legacy / media shells).
   */
  sticky?: boolean | undefined;
  className?: string | undefined;
};

/** Subpage header — back/action top-aligned with title so subtitle does not shift action. */
export function ScreenBar({
  title,
  subtitle,
  onBack,
  action,
  below,
  slideTitle = false,
  sticky = false,
  className,
}: ScreenBarProps) {
  const bar = (
    <header
      className={cn(
        'bg-surface flex items-center gap-1.5 px-3 py-1.5',
        below ? null : 'border-border-subtle border-b',
        sticky && !below && 'sticky top-0 z-20',
        'tab:items-start tab:gap-3 tab:border-b-0 tab:px-4 tab:pt-5 tab:pb-4',
        className
      )}
    >
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="text-ink hover:bg-surface-raised focus-visible:outline-brand grid h-10 w-10 shrink-0 place-items-center rounded-icon transition-colors duration-120 focus-visible:outline-2 tab:hidden"
      >
        <ChevronLeftIcon size="md" />
      </button>

      <button
        type="button"
        onClick={() => scrollShellToTop('smooth')}
        aria-label="Scroll to Top"
        className="min-w-0 flex-1 text-left"
      >
        {/*
          Phone: 52px bar (40px back button + 6px each side). 20px + 3px + 16px lines = 39px block, so the title
          and subtitle read as one group: ~11px above the capitals, ~10px between the lines, ~11.5px below the
          subtitle. Keep the gap under the outer padding, or the bar looks loose.
        */}
        <h1 className={cn('type-page-title text-ink max-tab:leading-5', !slideTitle && 'truncate')}>
          {slideTitle ? <SlidingText text={title} /> : title}
        </h1>
        <p className="text-muted mt-0.75 truncate text-2xs leading-4 font-medium tab:mt-1 tab:overflow-visible tab:text-body-sm tab:leading-relaxed tab:font-normal tab:whitespace-normal">
          {subtitle}
        </p>
      </button>

      {/* Reserve action width so the title never reflows when it appears. */}
      <div
        className={cn(
          'flex h-10 min-w-10 shrink-0 items-center justify-end gap-2',
          'tab:h-auto tab:min-w-0',
          !action && 'tab:hidden'
        )}
      >
        {action}
      </div>
    </header>
  );

  if (!below) return bar;

  return (
    <div className={cn('border-border-subtle bg-surface border-b tab:border-b-0', sticky && 'sticky top-0 z-20')}>
      {bar}
      <div className={cn(sticky && 'tab:border-border-subtle tab:bg-surface tab:border-b')}>{below}</div>
    </div>
  );
}
