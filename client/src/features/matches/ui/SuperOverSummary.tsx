import { cn } from '@/shared/lib/cn';
import { Badge } from '@/shared/ui/Badge';

import type { SuperOverRoundSummary } from '../lib/superOver';

type SuperOverSummaryProps = {
  rounds: SuperOverRoundSummary[];
  className?: string | undefined;
};

function outcomeText(round: SuperOverRoundSummary): string {
  if (round.outcome === 'tied') return 'Tied';
  if (round.outcome === 'open') return 'Stopped';
  return `${round.sides.find((s) => s.side === round.winnerSide)?.short ?? 'Side'} Won`;
}

/**
 * One row per Super Over round: label · scores in batting order · outcome.
 * The round winner's score is bold; a tied round reads evenly.
 */
export function SuperOverSummary({ rounds, className }: SuperOverSummaryProps) {
  if (!rounds.length) return null;

  return (
    <ul aria-label="Super Over" className={cn('flex flex-col gap-2', className)}>
      {rounds.map((round) => (
        <li key={round.round} className="flex items-center gap-2.5">
          <Badge
            variant="warning"
            className="type-overline bg-warning text-page w-26 shrink-0 justify-center whitespace-nowrap"
          >
            {round.label}
          </Badge>
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {round.sides.map((s) => {
              const won = round.outcome === 'won' && s.side === round.winnerSide;
              return (
                <span key={s.side} className="font-mono text-2xs whitespace-nowrap tabular-nums">
                  <span className={cn('mr-1', won ? 'font-bold text-ink' : 'font-semibold text-muted')}>{s.short}</span>
                  <span className={won ? 'font-bold text-ink' : 'font-semibold text-body'}>
                    {s.runs}-{s.wickets}
                  </span>
                </span>
              );
            })}
          </span>
          <span className={cn('type-overline shrink-0', round.outcome === 'won' ? 'text-positive' : 'text-dim')}>
            {outcomeText(round)}
          </span>
        </li>
      ))}
    </ul>
  );
}
