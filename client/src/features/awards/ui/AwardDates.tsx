import { cn } from '@/shared/lib/cn';
import { CheckIcon } from '@/shared/ui/icons';

import { awardPhase, formatAwardDay, formatAwardMoment } from '../lib/awardDisplay';
import type { AwardShow } from '../model/schemas';

/**
 * The show's three moments as one slim strip. The bar on top fills as the show moves on; only the next
 * moment carries a time, because that is the one people plan for.
 */
export function AwardDates({ show, label, className }: { show: AwardShow; label: string; className?: string }) {
  const phase = awardPhase(show);
  const { votingOpensAt, votingClosesAt, announcedAt } = show.timeline;
  const steps = [
    { name: phase >= 1 ? 'Opened' : 'Opens', of: 'Voting ', at: votingOpensAt, unset: 'To Be Set' },
    { name: phase >= 2 ? 'Closed' : 'Closes', of: 'Voting ', at: votingClosesAt, unset: 'To Be Set' },
    { name: 'Winners', of: '', at: announcedAt, unset: phase >= 3 ? 'Announced' : 'Coming Soon' },
  ];

  return (
    <ol aria-label={label} className={cn('grid grid-cols-3 gap-1', className)}>
      {steps.map((step, i) => {
        const done = phase > i;
        const next = phase === i;
        return (
          <li key={i} aria-current={next ? 'step' : undefined} className="flex min-w-0 flex-col">
            <span
              aria-hidden
              className={cn('mb-2 h-1 rounded-full', done ? 'bg-award-gold' : next ? 'bg-award-gold/40' : 'bg-ink/15')}
            />
            <span
              className={cn('text-2xs flex items-center gap-1 font-bold', done || next ? 'text-ink' : 'text-muted')}
            >
              <span className="sr-only">{step.of}</span>
              {step.name}
              {done ? <CheckIcon size="3xs" className="text-award-gold" /> : null}
            </span>
            <span className={cn('type-meta', next ? 'text-ink' : 'text-muted')}>
              {(next ? formatAwardMoment(step.at) : formatAwardDay(step.at)) ?? step.unset}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
