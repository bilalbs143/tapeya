import type { ComponentProps, KeyboardEvent } from 'react';

import { cn } from '@/shared/lib/cn';

export type ChoiceCardProps = ComponentProps<'button'> & {
  selected: boolean;
  /**
   * `radio` (default inside `ChoiceCardGroup`) — one of a mutually exclusive set; announces as a radio.
   * `toggle` — independent on/off tile; announces as a pressed button.
   */
  mode?: 'radio' | 'toggle' | undefined;
  /** `danger` for destructive picks (who is out). Same shape, danger border + wash. */
  tone?: 'brand' | 'danger' | undefined;
};

/**
 * Single-choice tile with more than one line of content (toss side, result winner, stream
 * orientation, tournament format). Same selected look as `Chip` / `RadioItem`: brand border +
 * brand wash — solid brand stays reserved for primary actions. Caller owns inner layout.
 * Mutually exclusive sets go inside `ChoiceCardGroup`.
 */
export function ChoiceCard({
  selected,
  mode = 'radio',
  tone = 'brand',
  className,
  type = 'button',
  ...props
}: ChoiceCardProps) {
  const selectedClass = tone === 'danger' ? 'border-danger bg-danger/12 text-ink' : 'border-brand bg-brand/12 text-ink';
  return (
    <button
      type={type}
      className={cn(
        'min-h-14 rounded-field border p-3 text-left transition-colors',
        'focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:pointer-events-none disabled:opacity-40',
        selected ? selectedClass : 'border-border bg-surface text-body hover:text-ink',
        className
      )}
      {...props}
      {...(mode === 'radio' ? { role: 'radio', 'aria-checked': selected } : { 'aria-pressed': selected })}
    />
  );
}

export type ChoiceCardGroupProps = ComponentProps<'div'> & {
  /** Accessible name for the set, e.g. "Toss winner". Use `aria-labelledby` when a visible label exists. */
  label?: string | undefined;
};

/** `role="radiogroup"` wrapper for `ChoiceCard`s — arrow keys move focus and select, like native radios. */
export function ChoiceCardGroup({ label, className, onKeyDown, ...props }: ChoiceCardGroupProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step || event.defaultPrevented) return;
    const cards = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'));
    const index = cards.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || cards.length < 2) return;
    event.preventDefault();
    const next = cards[(index + step + cards.length) % cards.length];
    next?.focus();
    next?.click();
  }

  /* tabIndex -1: focus lives on the cards; the group only routes arrow keys. */
  return (
    <div
      role="radiogroup"
      tabIndex={-1}
      aria-label={label}
      className={className}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}
