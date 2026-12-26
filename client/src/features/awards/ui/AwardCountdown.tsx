import { awardCountdownParts } from '../lib/awardDisplay';
import { useNow } from '../lib/useNow';
import type { AwardShow } from '../model/schemas';

type Props = {
  show: Pick<AwardShow, 'status' | 'votingOpen' | 'timeline' | 'resultsVisible'>;
};

/** Scoreboard clock to the next voting moment. Renders nothing outside those windows. */
export function AwardCountdown({ show }: Props) {
  const countdown = awardCountdownParts(show, useNow());
  if (!countdown) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="type-meta text-muted">{countdown.label}</span>
      <span className="sr-only">{countdown.value}</span>
      <span aria-hidden className="flex gap-1">
        {countdown.parts.map((part) => (
          <span
            key={part.unit}
            className="border-border-subtle bg-surface-raised bg-award-dots flex h-11 items-center gap-1 rounded-field border px-2 xs:px-2.5"
          >
            <span className="type-stat text-title text-ink">{part.value}</span>
            <span className="type-meta text-muted">{part.unit}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
