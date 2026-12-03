import { useState } from 'react';

import { getApiErrorMessage } from '@/shared/api/errors';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Button } from '@/shared/ui/Button';
import { ChoiceCard, ChoiceCardGroup } from '@/shared/ui/ChoiceCard';
import { Field } from '@/shared/ui/Field';
import { NumberStepper } from '@/shared/ui/NumberStepper';
import { toast } from '@/shared/ui/toast';

import { useFinishTieMutation, useStartSuperOverMutation } from '../api/matchesApi';
import { clampSuperOverBalls, SUPER_OVER_MAX_BALLS, SUPER_OVER_MIN_BALLS } from '../lib/superOver';
import type { ScoringSession, TieDecision } from '../model/scoringSession';

type Side = { id: number; name: string; short: string };

type SuperOverDecisionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  matchId: number;
  session: ScoringSession;
  decision: TieDecision;
  home: Side;
  away: Side;
};

/**
 * Level scores: Play Super Over / Finish as Tie, then one setup step
 * (balls, wickets, who bats first) — docs/SUPER_OVER.md §3.1–3.2.
 */
export function SuperOverDecisionDialog({
  open,
  onOpenChange,
  matchId,
  session,
  decision,
  home,
  away,
}: SuperOverDecisionDialogProps) {
  const [step, setStep] = useState<'choose' | 'setup'>('choose');
  const [balls, setBalls] = useState(decision.defaultBalls);
  const [wickets, setWickets] = useState(decision.defaultWickets);
  const [battingFirstId, setBattingFirstId] = useState<number>(decision.defaultBattingFirstTeamId ?? away.id);

  const [startSuperOver, startState] = useStartSuperOverMutation();
  const [finishTie, finishState] = useFinishTieMutation();

  // Reset on open — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setStep('choose');
      setBalls(decision.defaultBalls);
      setWickets(decision.defaultWickets);
      setBattingFirstId(decision.defaultBattingFirstTeamId ?? away.id);
    }
  }

  const busy = startState.isLoading || finishState.isLoading;
  const again = decision.nextRound > 1;

  async function run(action: () => Promise<unknown>, fallback: string, done?: string) {
    try {
      await action();
      if (done) toast({ title: done, tone: 'success' });
      onOpenChange(false);
    } catch (error) {
      toast({ title: getApiErrorMessage(error, fallback), tone: 'error' });
    }
  }

  const title = again ? 'Super Over Tied' : 'Scores Level';
  const description = !decision.canFinishTie
    ? `${session.runs} each. This fixture must be decided by a Super Over.`
    : again
      ? `${session.runs} each. Play another Super Over, or finish the match as a tie.`
      : `${session.runs} each. Settle it with a Super Over, or finish the match as a tie.`;

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>
          {step === 'setup' ? (again ? `Super Over ${decision.nextRound}` : 'Super Over') : title}
        </DialogTitle>
        <DialogDescription>
          {step === 'setup' ? 'Pick the length, wickets and who bats first.' : description}
        </DialogDescription>
      </DialogHeader>

      {step === 'choose' ? (
        <DialogFooter>
          {decision.canFinishTie ? (
            <Button
              variant="secondary"
              disabled={busy}
              loading={finishState.isLoading}
              onClick={() =>
                void run(() => finishTie({ matchId }).unwrap(), 'Could not finish the match.', 'Match Tied')
              }
            >
              Finish as Tie
            </Button>
          ) : null}
          <Button disabled={busy} onClick={() => setStep('setup')}>
            {again ? 'Play Another Super Over' : 'Play Super Over'}
          </Button>
        </DialogFooter>
      ) : (
        <>
          <DialogBody>
            <Field label="Balls" required>
              <NumberStepper
                value={balls}
                min={SUPER_OVER_MIN_BALLS}
                max={SUPER_OVER_MAX_BALLS}
                decreaseLabel="Fewer balls"
                increaseLabel="More balls"
                onChange={(next) => setBalls(clampSuperOverBalls(next))}
              />
            </Field>

            <Field label="Wickets" required hint={`${wickets + 1} batters can bat`}>
              <NumberStepper
                value={wickets}
                min={1}
                max={decision.maxWickets}
                decreaseLabel="Fewer wickets"
                increaseLabel="More wickets"
                onChange={setWickets}
              />
            </Field>

            <Field label="Bats First" required>
              <ChoiceCardGroup label="Bats first" className="flex gap-2">
                {[home, away].map((side) => (
                  <ChoiceCard
                    key={side.id}
                    selected={battingFirstId === side.id}
                    className="flex flex-1 flex-col items-center justify-center text-center"
                    onClick={() => setBattingFirstId(side.id)}
                  >
                    <span className="text-body-sm font-bold text-ink">{side.short}</span>
                    <span className="type-meta text-muted mt-0.5 line-clamp-1">{side.name}</span>
                  </ChoiceCard>
                ))}
              </ChoiceCardGroup>
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={() => setStep('choose')}>
              Back
            </Button>
            <Button
              disabled={busy}
              loading={startState.isLoading}
              onClick={() =>
                void run(
                  () => startSuperOver({ matchId, balls, wickets, battingFirstTeamId: battingFirstId }).unwrap(),
                  'Could not start the Super Over.',
                  'Super Over Ready'
                )
              }
            >
              Start Super Over
            </Button>
          </DialogFooter>
        </>
      )}
    </BaseDialog>
  );
}
