import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { ChoiceCard, ChoiceCardGroup } from '@/shared/ui/ChoiceCard';

import type { ScoringSide } from '../model/scoringFixture';
import type { useMatchToss } from './useMatchToss';

type MatchTossFlow = ReturnType<typeof useMatchToss>;

type MatchTossBodyProps = {
  flow: MatchTossFlow;
};

function TeamOption({ team, selected, onClick }: { team: ScoringSide; selected: boolean; onClick: () => void }) {
  return (
    <ChoiceCard
      selected={selected}
      onClick={onClick}
      className="flex min-w-0 flex-1 flex-col items-center px-3 py-4 text-center"
    >
      <Avatar crest name={team.short || team.name} size="lg" className="mb-2" />
      <span className="max-w-full truncate text-body-sm font-bold text-ink">{team.short}</span>
      <span className="type-meta text-muted mt-0.5 max-w-full truncate">{team.name}</span>
    </ChoiceCard>
  );
}

function Decision({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <ChoiceCard
      selected={selected}
      onClick={onClick}
      className="flex flex-1 items-center justify-center text-body-lg font-bold"
    >
      {label}
    </ChoiceCard>
  );
}

/** Bottom sheet: winner, bat/bowl, start scoring. */
export function MatchTossBody({ flow }: MatchTossBodyProps) {
  const {
    home,
    away,
    winner,
    setWinner,
    decision,
    setDecision,
    decisions,
    ready,
    subtitle,
    summary,
    saving,
    save,
    dismiss,
  } = flow;

  if (!home || !away) return null;

  return (
    <div className="bg-veil-deep relative flex h-full flex-col justify-end">
      <button type="button" aria-label="Dismiss" className="absolute inset-0" onClick={dismiss} />
      <div className="border-border-subtle bg-surface relative z-10 max-h-[92%] overflow-y-auto rounded-t-sheet border-t px-4 pt-2 pb-5 tab:mx-auto tab:mb-8 tab:w-full tab:max-w-[420px] tab:rounded-card tab:border">
        <span aria-hidden className="bg-border mx-auto mt-1 mb-4 block h-1 w-9 rounded-full" />
        <h1 className="text-title font-bold tracking-tight text-ink">Toss</h1>
        <p className="type-meta text-dim mt-1 truncate">{subtitle}</p>

        <p className="type-overline text-dim mt-5 mb-2.5">Who won the toss?</p>
        <ChoiceCardGroup label="Who won the toss?" className="mb-5 flex gap-2.5">
          <TeamOption team={home} selected={winner === 'home'} onClick={() => setWinner('home')} />
          <TeamOption team={away} selected={winner === 'away'} onClick={() => setWinner('away')} />
        </ChoiceCardGroup>

        <p className="type-overline text-dim mb-2.5">And Decided To</p>
        <ChoiceCardGroup label="Decided to" className="mb-4 flex gap-2.5">
          {decisions.map((option) => (
            <Decision
              key={option.value}
              label={option.label}
              selected={decision === option.value}
              onClick={() => setDecision(option.value)}
            />
          ))}
        </ChoiceCardGroup>

        {ready && summary ? (
          <p className="border-border-subtle bg-surface mb-4 rounded-panel border px-3.5 py-3.5 text-2xs font-semibold text-ink">
            {summary}
          </p>
        ) : (
          <p className="text-dim mb-4 text-2xs leading-relaxed">
            Saving the toss locks this fixture and opens the scoring pad.
          </p>
        )}

        <Button variant="positive" size="lg" block disabled={!ready} loading={saving} onClick={() => void save()}>
          Start Scoring
        </Button>
      </div>
    </div>
  );
}
