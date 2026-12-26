import { nomineeMeta, orderNominees, voteShare, winnerNames } from '@/features/awards/lib/awardDisplay';
import { isFanVoteCategory } from '@/features/awards/lib/voteRules';
import type { AwardCategory, AwardNominee } from '@/features/awards/model/schemas';

import { cn } from '@/shared/lib/cn';
import { Avatar, Badge, ListRow } from '@/shared/ui';
import { CheckIcon, TrophyIcon } from '@/shared/ui/icons';

import { AwardMedal } from '../AwardMedal';
import { NomineePortrait } from './NomineePortrait';

function formatVotes(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'vote' : 'votes'}`;
}

function RankPip({ rank }: { rank: number }) {
  return (
    <span
      className={cn(
        'type-stat text-3xs grid h-6 w-6 shrink-0 place-items-center rounded-full',
        rank === 1 ? 'bg-award-gold text-media-ink' : 'bg-surface-raised text-muted'
      )}
    >
      {rank}
    </span>
  );
}

function ResultLine({ nominee, total }: { nominee: AwardNominee; total: number }) {
  if (nominee.voteCount == null) return null;
  const share = voteShare(nominee.voteCount, total);
  return (
    <span className="flex items-center gap-2">
      <span className="bg-surface-raised h-1.5 min-w-10 flex-1 overflow-hidden rounded-full">
        <span
          className={cn('block h-full rounded-full', nominee.isWinner ? 'bg-award-gold' : 'bg-brand')}
          style={{ width: `${share}%` }}
        />
      </span>
      <span className="shrink-0 tabular-nums">
        {formatVotes(nominee.voteCount)} · {share}%
      </span>
    </span>
  );
}

/** Second and third stand lower than the winner; screen order is 2 · 1 · 3. */
const STEPS = [
  { order: 'order-2', width: 'w-[38%] max-w-44', plinth: 'h-16', delay: 240 },
  { order: 'order-1', width: 'w-[27%] max-w-32', plinth: 'h-10', delay: 120 },
  { order: 'order-3', width: 'w-[27%] max-w-32', plinth: 'h-7', delay: 0 },
] as const;

/**
 * The reveal at the top of a decided category. A fan vote with ranks gets a podium (third place rises
 * first, the winner last); a panel pick has no runners-up to rank, so the winner stands alone.
 * Joint winners all get the winner's step.
 */
export function WinnerPodium({ category }: { category: AwardCategory }) {
  const winners = category.nominees.filter((n) => n.isWinner);
  const [winner] = winners;
  if (!winner) return null;
  const joint = winners.length > 1;
  const ranked = isFanVoteCategory(category) && category.nominees.every((n) => n.rank != null);
  const total = category.nominees.reduce((sum, n) => sum + (n.voteCount ?? 0), 0);
  const placed = ranked ? orderNominees(category.nominees, true) : winners;

  return (
    <div className="flex flex-col items-center gap-4 px-4 pt-2">
      <ol className="flex w-full items-end justify-center gap-2.5">
        {placed.slice(0, STEPS.length).map((nominee, i) => {
          const step = STEPS[i] ?? STEPS[2];
          const first = nominee.isWinner;
          return (
            <li
              key={nominee.id}
              style={{ animationDelay: `${step.delay}ms` }}
              className={cn(
                'animate-award-rise relative flex flex-col',
                step.order,
                joint ? 'w-[30%] max-w-36' : step.width
              )}
            >
              {first ? (
                <span
                  aria-hidden
                  className="bg-award-glow absolute -inset-x-12 -top-10 bottom-0 [--award-glow:var(--c-award-gold)]"
                />
              ) : null}
              <NomineePortrait nominee={nominee} mark={first ? 'winner' : null} priority className="z-10" />
              {first ? <AwardMedal size="sm" ribbon={false} className="absolute -top-4 -right-4 z-20" /> : null}
              {ranked ? (
                <span
                  className={cn(
                    'mx-1 flex flex-col items-center justify-center rounded-b-panel border border-t-0',
                    first ? STEPS[0].plinth : step.plinth,
                    first
                      ? 'border-award-gold/50 bg-award-gold/20 text-award-gold-text'
                      : 'border-border-subtle bg-surface-raised text-muted'
                  )}
                >
                  <span className={cn('type-stat', first ? 'text-display-sm' : 'text-body-sm')}>{nominee.rank}</span>
                </span>
              ) : null}
              {first && !joint ? null : (
                <span className="type-meta text-body mt-1.5 truncate text-center">{nominee.displayName}</span>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col items-center gap-0.5 text-center">
        <span className="type-overline text-award-gold-text inline-flex items-center gap-1">
          <TrophyIcon size="3xs" />
          {joint ? 'Joint Winners' : 'Winner'}
        </span>
        <span className="text-display-sm text-ink font-bold tracking-tight text-balance">{winnerNames(winners)}</span>
        {!joint && nomineeMeta(winner) ? <span className="type-meta text-muted">{nomineeMeta(winner)}</span> : null}
        {ranked && !joint && winner.voteCount != null ? (
          <span className="type-meta text-body tabular-nums">
            {formatVotes(winner.voteCount)} · {voteShare(winner.voteCount, total)}%
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Ranked list under the winner: rank, vote share bar for fan votes, the viewer's pick marked. */
export function CategoryResults({
  category,
  votedNomineeId,
}: {
  category: AwardCategory;
  votedNomineeId: number | null;
}) {
  const fanVote = isFanVoteCategory(category);
  const nominees = orderNominees(category.nominees, true);
  const total = fanVote ? nominees.reduce((sum, n) => sum + (n.voteCount ?? 0), 0) : 0;

  return (
    <div className="border-border-subtle bg-surface overflow-hidden rounded-card border">
      {nominees.map((nominee) => {
        const winner = nominee.isWinner;
        const yours = nominee.id === votedNomineeId;
        return (
          <ListRow
            key={nominee.id}
            className={cn(winner ? 'bg-award-gold/10' : yours ? 'bg-brand/10' : undefined)}
            leading={
              <span className="flex items-center gap-2.5">
                {fanVote && nominee.rank != null ? <RankPip rank={nominee.rank} /> : null}
                <Avatar
                  src={nominee.avatarUrl ?? undefined}
                  name={nominee.displayName}
                  size="lg"
                  className={winner ? 'ring-award-gold ring-offset-surface ring-2 ring-offset-2' : undefined}
                />
              </span>
            }
            title={
              <span className="inline-flex max-w-full items-center gap-1.5">
                <span className="truncate">{nominee.displayName}</span>
                {winner ? (
                  <>
                    <TrophyIcon size="2xs" className="text-award-gold-text shrink-0" />
                    <span className="sr-only">Winner</span>
                  </>
                ) : null}
                {yours ? (
                  <Badge variant="brand" className="shrink-0">
                    <CheckIcon size="4xs" />
                    Your Vote
                  </Badge>
                ) : null}
              </span>
            }
            subtitle={fanVote ? <ResultLine nominee={nominee} total={total} /> : (nomineeMeta(nominee) ?? undefined)}
          />
        );
      })}
    </div>
  );
}
