import { Button } from '@/shared/ui/Button';

type TiePendingCardProps = {
  runs: number;
  /** A Super Over just tied (round 2+), rather than the main match. */
  again: boolean;
  /** False for knockouts (round 1): a Super Over is the only way on. */
  canFinishTie: boolean;
  onChoose: () => void;
};

/** Pad placeholder while level scores wait for the scorer's Super Over / Tie decision. */
export function TiePendingCard({ runs, again, canFinishTie, onChoose }: TiePendingCardProps) {
  return (
    <div className="border-border-subtle bg-surface flex flex-col gap-3 rounded-card border px-3.5 py-3.5">
      <div>
        <p className="type-overline text-dim">{again ? 'Super Over Tied' : 'Scores Level'}</p>
        <p className="font-mono mt-1.5 text-score font-bold text-ink tabular-nums">{runs} each</p>
        <p className="text-muted mt-1 text-2xs leading-snug">
          {canFinishTie
            ? "The match isn't over yet. Play a Super Over or finish it as a tie."
            : "The match isn't over yet. This fixture goes to a Super Over."}
        </p>
      </div>
      <Button size="md" block onClick={onChoose}>
        Choose What Happens
      </Button>
    </div>
  );
}
