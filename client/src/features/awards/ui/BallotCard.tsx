import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { CheckIcon, ChevronRightIcon } from '@/shared/ui/icons';

import { categoryAccentStyle } from '../lib/categoryIdentity';
import { categoryBallot } from '../lib/voteRules';
import type { AwardShowDocument, AwardViewer } from '../model/schemas';
import { awardsRoutes } from '../routes';

type Props = { doc: AwardShowDocument; viewer: AwardViewer | null; className?: string | undefined };

type RingPart = { id: number; color: string | null; index: number; voted: boolean };

/**
 * This viewer's ballot in one row: how far along they are and what is next. While votes are left the row
 * opens the next one. Only for an eligible viewer while voting is open — anyone else has no ballot to
 * fill, and "All Votes In" would be wrong.
 */
export function BallotCard({ doc, viewer, className }: Props) {
  if (!doc.show.votingOpen || !viewer?.canVote) return null;
  const ballots = doc.categories
    .map((category, index) => ({ category, index, kind: categoryBallot(category, doc.show, viewer).kind }))
    .filter((ballot) => ballot.kind !== 'hidden');
  if (ballots.length === 0) return null;
  const voted = ballots.filter((ballot) => ballot.kind === 'voted').length;
  const left = ballots.length - voted;
  const next = ballots.find((ballot) => ballot.kind === 'open')?.category;

  const row = (
    <>
      <BallotRing
        parts={ballots.map(({ category, index, kind }) => ({
          id: category.id,
          color: category.color,
          index,
          voted: kind === 'voted',
        }))}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-card-title text-ink">{left === 0 ? 'All Votes In' : 'Your Ballot'}</span>
        <span className={cn('type-meta text-muted', left > 0 && 'truncate')}>
          {left === 0
            ? 'Winners Revealed After Voting Closes'
            : voted > 0 && next
              ? `Next: ${next.title}`
              : `${left} ${left === 1 ? 'Vote' : 'Votes'} to Cast`}
        </span>
      </span>
      {next ? <ChevronRightIcon size="xs" className="text-muted shrink-0" /> : null}
    </>
  );
  const box = 'border-border-subtle bg-surface flex items-center gap-3 rounded-card border px-4 py-3';

  return (
    <section aria-label="Your Ballot" className={className}>
      {next ? (
        <Link
          to={awardsRoutes.category(doc.show.slug, next.id)}
          className={cn(
            box,
            'hover:border-border focus-visible:outline-brand transition-[scale,border-color] duration-120 ease-standard active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2'
          )}
        >
          {row}
        </Link>
      ) : (
        <div className={box}>{row}</div>
      )}
    </section>
  );
}

/** One arc per category, in that category's colour once voted. The count sits inside, then a gold tick. */
function BallotRing({ parts }: { parts: RingPart[] }) {
  const voted = parts.filter((part) => part.voted).length;
  const done = voted === parts.length;
  const span = 100 / parts.length;
  const gap = parts.length === 1 ? 0 : Math.min(5, span / 3);
  return (
    <span className="relative grid h-12 w-12 shrink-0 place-items-center">
      <svg aria-hidden viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
        {parts.map((part, i) => (
          <circle
            key={part.id}
            cx="24"
            cy="24"
            r="21.5"
            pathLength="100"
            fill="none"
            strokeWidth="4"
            strokeDasharray={`${span - gap} ${100 - span + gap}`}
            strokeDashoffset={-(i * span + gap / 2)}
            style={categoryAccentStyle(part.color, part.index)}
            className={part.voted ? 'stroke-award-accent' : 'stroke-border'}
          />
        ))}
      </svg>
      {done ? (
        <span className="bg-award-gold text-media-ink grid h-8 w-8 place-items-center rounded-full">
          <CheckIcon size="xs" />
        </span>
      ) : (
        <span className="type-stat text-2xs text-ink">
          <span aria-hidden>
            {voted}/{parts.length}
          </span>
          <span className="sr-only">
            {voted} of {parts.length} Voted
          </span>
        </span>
      )}
    </span>
  );
}
