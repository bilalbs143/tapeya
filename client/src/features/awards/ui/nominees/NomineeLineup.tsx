import { nomineeInitials } from '@/features/awards/lib/awardDisplay';
import type { AwardNominee } from '@/features/awards/model/schemas';

import { cn } from '@/shared/lib/cn';

const LIMIT = 4;

/**
 * Broadcast line-up: slanted player panels, edge to edge. Players in `focusIds` (your pick, or
 * the winners) lead the line and stay lit while the rest dim. Decorative — the card's text says the same.
 */
export function NomineeLineup({
  nominees,
  focusIds = [],
  className,
}: {
  nominees: AwardNominee[];
  focusIds?: number[];
  className?: string;
}) {
  const lit = nominees.filter((n) => focusIds.includes(n.id));
  const ordered = [...lit, ...nominees.filter((n) => !lit.includes(n))];
  const shown = ordered.slice(0, LIMIT);
  const more = nominees.length - shown.length;

  return (
    <span aria-hidden className={cn('flex h-28 gap-1 overflow-hidden md:h-48', className)}>
      {shown.map((nominee, i) => (
        <span
          key={nominee.id}
          className={cn(
            'bg-award-accent/15 relative min-w-0 flex-1 -skew-x-6 overflow-hidden',
            // The outer panels run past the card edge, so the slant leaves no gap there.
            i === 0 && '-ml-3',
            i === shown.length - 1 && '-mr-3',
            lit.length > 0 && (lit.includes(nominee) ? 'flex-2 md:flex-1' : 'opacity-35 grayscale')
          )}
        >
          {nominee.avatarUrl ? (
            <img
              src={nominee.avatarUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full skew-x-6 scale-120 object-cover object-top"
            />
          ) : (
            <span className="text-title-sm text-ink/80 absolute inset-0 grid skew-x-6 place-items-center font-bold">
              {nomineeInitials(nominee.displayName)}
            </span>
          )}
          <span className="from-surface-navy/80 absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t to-transparent" />
          {more > 0 && i === shown.length - 1 ? (
            <span className="bg-media-ink/60 type-stat text-title-sm absolute inset-0 grid skew-x-6 scale-120 place-items-center text-white">
              +{more}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
}
