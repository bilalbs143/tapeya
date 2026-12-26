import { cn } from '@/shared/lib/cn';

import { awardCountdown } from '../lib/awardDisplay';
import { useNow } from '../lib/useNow';
import { decisionLabel, isFanVoteCategory } from '../lib/voteRules';
import type { AwardCategory, AwardShow } from '../model/schemas';
import { CategoryGlyph } from './CategoryGlyph';

/** Scoreboard header of a category: what it is, how it's decided, and the clock while voting runs. */
export function CategoryBoard({ category, show }: { category: AwardCategory; show: AwardShow }) {
  const now = useNow();
  const fanVote = isFanVoteCategory(category);
  // The show's voting clock only means something on a fan-vote ballot.
  const countdown = fanVote && !category.revealed ? awardCountdown(show, now) : null;
  const count = category.nominees.length;

  return (
    // Short phones drop the figures (the lobby has them) to keep the player's name above the Vote button.
    <header className="border-border-subtle bg-surface-raised relative mx-4 overflow-hidden rounded-card border">
      <span aria-hidden className="bg-award-accent absolute inset-x-0 top-0 h-0.75" />
      <div className="bg-award-dots flex items-center gap-3 px-4 pt-4 pb-3">
        <CategoryGlyph category={category} />
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-bold tracking-tight text-[var(--award-title,var(--c-ink))]">
            {category.title}
          </h1>
          {category.description ? (
            <p className="type-meta text-muted mt-0.5 line-clamp-2">{category.description}</p>
          ) : null}
        </div>
      </div>
      <dl className="border-border-subtle divide-border-subtle flex divide-x border-t short:hidden">
        <BoardCell label={count === 1 ? 'Nominee' : 'Nominees'} value={String(count).padStart(2, '0')} />
        <BoardCell label="Decided By" value={decisionLabel(category)} words />
        {countdown ? <BoardCell label={show.votingOpen ? 'Closes In' : 'Opens In'} value={countdown.value} /> : null}
      </dl>
    </header>
  );
}

function BoardCell({ label, value, words = false }: { label: string; value: string; words?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col-reverse items-center px-2 py-1.5 text-center">
      <dt className="type-meta text-muted">{label}</dt>
      <dd className={cn('text-body-sm text-ink', words ? 'font-bold' : 'type-stat')}>{value}</dd>
    </div>
  );
}
