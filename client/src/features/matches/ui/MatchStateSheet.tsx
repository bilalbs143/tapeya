import { useId, useState } from 'react';

import { useGetEnumsQuery } from '@/shared/api/enumsApi';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { enumOptions } from '@/shared/model/enums';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Textarea } from '@/shared/ui/Input';
import { RadioGroup, RadioItem } from '@/shared/ui/RadioGroup';
import { ErrorState, Skeleton } from '@/shared/ui/states';
import { SwitchRow } from '@/shared/ui/Switch';

export type MatchStateAction = 'revise_target' | 'end_innings';

type MatchStateSheetProps = {
  action: MatchStateAction | null;
  onOpenChange: (open: boolean) => void;
  battingShort: string;
  scoreLine: string;
  oversDisplay: string | null;
  oversPerSide: number | null;
  currentTarget: number | null;
  runsNow: number;
  ballsLeft: number | null;
  saving?: boolean | undefined;
  onReviseTarget: (payload: { target: number; then: 'continue' | 'end_innings' }) => void;
  onEndInnings: (payload: { reason: string; comments: string; pointsAwardedEach: boolean }) => void;
};

/** 2a — Revise Target and End Innings. API fields from app lifecycle. */

export function MatchStateSheet({
  action,
  onOpenChange,
  battingShort,
  scoreLine,
  oversDisplay,
  oversPerSide,
  currentTarget,
  runsNow,
  ballsLeft,
  saving = false,
  onReviseTarget,
  onEndInnings,
}: MatchStateSheetProps) {
  const open = action === 'revise_target' || action === 'end_innings';
  const { data: enums, isLoading, isError, refetch } = useGetEnumsQuery(undefined, { skip: !open });
  const endReasons = enumOptions(enums, 'innings_end_reason').filter((o) =>
    ['rain', 'captain', 'referee', 'out_of_time'].includes(o.value)
  );

  const [target, setTarget] = useState(String(currentTarget ?? 1));
  const [then, setThen] = useState<'continue' | 'end_innings'>('continue');
  const [reason, setReason] = useState('rain');
  const [comments, setComments] = useState('');
  const [pointsEach, setPointsEach] = useState(false);
  const pointsEachId = useId();

  // Reseat on open, action switch, or server target change — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevAction, setPrevAction] = useState(action);
  const [prevCurrentTarget, setPrevCurrentTarget] = useState(currentTarget);
  if (open !== prevOpen || action !== prevAction || currentTarget !== prevCurrentTarget) {
    setPrevOpen(open);
    setPrevAction(action);
    setPrevCurrentTarget(currentTarget);
    if (open) {
      setTarget(String(currentTarget ?? 1));
      setThen('continue');
      setReason(endReasons[0]?.value ?? 'rain');
      setComments('');
      setPointsEach(false);
    }
  }

  if (!open) return null;

  const targetNum = Number(target) || 0;
  const needMore = Math.max(0, targetNum - runsNow);
  const showPoints = reason === 'rain' || reason === 'out_of_time';

  function bump(delta: number) {
    setTarget(String(Math.min(999, Math.max(1, targetNum + delta))));
  }

  function commit() {
    if (action === 'revise_target') {
      const n = Math.min(999, Math.max(1, targetNum || 1));
      onReviseTarget({ target: n, then });
      return;
    }
    if (!reason) return;
    onEndInnings({
      reason,
      comments: comments.trim(),
      pointsAwardedEach: showPoints ? pointsEach : false,
    });
  }

  return (
    <BaseDialog open onOpenChange={onOpenChange}>
      {action === 'revise_target' ? (
        <>
          <DialogHeader>
            <DialogTitle>Revise Target</DialogTitle>
            <DialogDescription>
              {battingShort} are chasing. The new target applies from the next ball.
            </DialogDescription>
          </DialogHeader>

          <DialogForm
            onSubmit={(e) => {
              e.preventDefault();
              commit();
            }}
          >
            <DialogBody>
              <div className="border-border-subtle flex gap-3 rounded-field border px-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="type-overline text-dim">Current Target</p>
                  <p className="font-mono mt-0.5 text-title leading-normal font-bold text-ink">
                    {currentTarget ?? '—'}
                  </p>
                </div>
                <div className="bg-border-subtle w-px shrink-0 self-stretch" />
                <div className="min-w-0 flex-1">
                  <p className="type-overline text-dim">Score Now</p>
                  <p className="font-mono mt-0.5 text-title leading-normal font-bold text-ink">{scoreLine}</p>
                </div>
              </div>

              <Field
                label="New Target (Runs to Win)"
                required
                hint={`1–999. ${battingShort} would need ${needMore} more${ballsLeft != null ? ` from ${ballsLeft} balls` : ''}.`}
              >
                {({ id }) => (
                  <div className="border-brand bg-surface focus-within:outline-brand flex min-h-13 items-center rounded-field border pr-1.5 pl-3.5 focus-within:outline-2 focus-within:outline-offset-2">
                    <input
                      id={id}
                      inputMode="numeric"
                      value={target}
                      onChange={(e) => setTarget(e.target.value.replace(/\D/g, '').slice(0, 3))}
                      className="font-mono min-w-0 flex-1 bg-transparent text-display-sm font-bold text-ink outline-none"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => bump(-1)}
                        aria-label="Lower Target"
                        className="border-border-subtle bg-surface text-muted focus-visible:outline-brand grid h-11 w-11 place-items-center rounded-icon border font-mono text-title-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => bump(1)}
                        aria-label="Raise Target"
                        className="border-border-subtle bg-surface text-muted focus-visible:outline-brand grid h-11 w-11 place-items-center rounded-icon border font-mono text-title-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}
              </Field>

              <Field label="Then" required>
                <RadioGroup
                  value={then}
                  onValueChange={(v) => setThen(v === 'end_innings' ? 'end_innings' : 'continue')}
                  aria-label="Then"
                  className="gap-1.5"
                >
                  <RadioItem value="continue" description="Back to the pad, new target live">
                    Continue Innings
                  </RadioItem>
                  <RadioItem value="end_innings" description="Settle the result against the new target">
                    End Innings
                  </RadioItem>
                </RadioGroup>
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button type="submit" size="md" loading={saving}>
                Save Target
              </Button>
            </DialogFooter>
          </DialogForm>
        </>
      ) : (
        <>
          <DialogHeader>
            <DialogTitle>End Innings Early</DialogTitle>
            <DialogDescription>
              {battingShort} {scoreLine} after {oversDisplay ?? '—'} of {oversPerSide ?? 20} overs. This can&apos;t be
              undone.
            </DialogDescription>
          </DialogHeader>

          <DialogForm
            onSubmit={(e) => {
              e.preventDefault();
              commit();
            }}
          >
            <DialogBody>
              {isError ? (
                <ErrorState title="Couldn’t Load End Reasons" onRetry={() => void refetch()} />
              ) : isLoading && endReasons.length === 0 ? (
                <Skeleton className="h-24 w-full rounded-field" />
              ) : (
                <Field label="Reason" required>
                  <RadioGroup value={reason} onValueChange={setReason} aria-label="Reason" className="gap-1.5">
                    {endReasons.map((item) => (
                      <RadioItem key={item.value} value={item.value}>
                        {item.label}
                      </RadioItem>
                    ))}
                  </RadioGroup>
                </Field>
              )}

              {showPoints ? (
                <SwitchRow
                  boxed
                  id={pointsEachId}
                  label="Award 1 Point Each"
                  description={<>For rain or time no-results, when the league needs a points split</>}
                  checked={pointsEach}
                  onCheckedChange={setPointsEach}
                />
              ) : null}

              <Textarea
                label="Comments"
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="Play stopped 19:04, ground unfit…"
                className="min-h-15.5"
              />
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" size="md" disabled={saving} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" size="md" loading={saving} disabled={!reason}>
                End Innings
              </Button>
            </DialogFooter>
          </DialogForm>
        </>
      )}
    </BaseDialog>
  );
}
