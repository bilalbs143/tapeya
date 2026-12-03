import { useId, useState } from 'react';

import { useDismissalOptions } from '@/shared/api/enumsApi';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { Chip } from '@/shared/ui/Chip';
import { ChoiceCard, ChoiceCardGroup } from '@/shared/ui/ChoiceCard';
import { Field } from '@/shared/ui/Field';
import { Form } from '@/shared/ui/Form';
import { InfoIcon } from '@/shared/ui/icons';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';
import { SwitchRow } from '@/shared/ui/Switch';

import { dismissalNeedsFielder } from '../lib/storeBallPayload';

export type WicketChoice = {
  dismissalType: string;
  outPlayerId: number;
  fielderId: number | null;
  isWide?: boolean | undefined;
  isNoBall?: boolean | undefined;
  /** Runs completed before the wicket — maps to `runout_extra_runs` for run out. */
  runoutExtraRuns?: number | undefined;
  dontCountBall?: boolean | undefined;
};

type EndKey = 'striker' | 'nonStriker';

type BatterFace = {
  id: number;
  name: string;
  runs?: number | undefined;
  balls?: number | undefined;
};

type FielderFace = {
  id: number;
  name: string;
  role?: string | undefined;
};

type WicketSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  freeHit: boolean;
  /** Illegal-ball wicket context from overflow. */
  fromExtra?: 'wd' | 'nb' | null | undefined;
  striker: BatterFace | null;
  nonStriker: BatterFace | null;
  fielders: FielderFace[];
  bowlerName?: string | null | undefined;
  overNumber?: number | undefined;
  ballInOver?: number | undefined;
  onConfirm: (choice: WicketChoice) => void;
};

/** How-out grid, then detail (who / fielder / runs / count ball). Summary after Record. */

export function WicketSheet({
  open,
  onOpenChange,
  freeHit,
  fromExtra = null,
  striker,
  nonStriker,
  fielders,
  bowlerName = null,
  overNumber,
  ballInOver,
  onConfirm,
}: WicketSheetProps) {
  const [step, setStep] = useState<'how' | 'detail'>('how');
  const [dismissal, setDismissal] = useState<string | null>(null);
  const [whoIsOut, setWhoIsOut] = useState<EndKey>('striker');
  const [fielderId, setFielderId] = useState<number | null>(null);
  const [runs, setRuns] = useState(0);
  const [countBall, setCountBall] = useState(true);
  const countBallId = useId();
  const { options: dismissals, enums, isLoading, isError, refetch } = useDismissalOptions();

  // Reset when sheet opens or illegal-ball context changes — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevFromExtra, setPrevFromExtra] = useState(fromExtra);
  if (open !== prevOpen || fromExtra !== prevFromExtra) {
    setPrevOpen(open);
    setPrevFromExtra(fromExtra);
    if (open) {
      setStep('how');
      setDismissal(null);
      setWhoIsOut('striker');
      setFielderId(null);
      setRuns(fromExtra ? 1 : 0);
      setCountBall(fromExtra == null);
    }
  }

  const needsFielder = dismissal != null && dismissalNeedsFielder(dismissal, enums);
  const eitherEnd = dismissal != null && allowsEitherEnd(dismissal);
  const labelFor = (value: string) => dismissals.find((d) => d.value === value)?.label ?? value;

  const howMeta = [
    overNumber != null ? `Over ${overNumber}` : null,
    ballInOver != null ? `Ball ${ballInOver}` : null,
    striker?.name ? `${striker.name} on strike` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const detailMeta =
    bowlerName &&
    dismissal != null &&
    !['run_out', 'mankad', 'obstructing_the_field', 'retired_out', 'retired', 'retired_hurt', 'timed_out'].includes(
      dismissal
    )
      ? `Credited to ${bowlerName}`
      : `Who's out${needsFielder ? ', who fielded' : ''}, runs, ball count`;

  const selectedDismissal = dismissal != null ? dismissals.find((d) => d.value === dismissal) : undefined;
  const canContinue = dismissal != null && (!freeHit || Boolean(selectedDismissal?.valid_on_free_hit));
  const canRecord = dismissal != null && (!needsFielder || fielderId != null);

  function pickHow(value: string) {
    const option = dismissals.find((d) => d.value === value);
    if (freeHit && option && !option.valid_on_free_hit) return;
    setDismissal(value);
  }

  function goDetail() {
    if (!dismissal) return;
    setWhoIsOut(dismissal === 'mankad' ? 'nonStriker' : 'striker');
    setFielderId(null);
    setRuns(fromExtra ? 1 : 0);
    setCountBall(fromExtra == null);
    setStep('detail');
  }

  function commit() {
    if (!dismissal) return;
    if (needsFielder && fielderId == null) return;

    const outPlayerId =
      eitherEnd || dismissal === 'mankad'
        ? whoIsOut === 'nonStriker'
          ? (nonStriker?.id ?? null)
          : (striker?.id ?? null)
        : (striker?.id ?? null);

    if (outPlayerId == null) return;

    onConfirm({
      dismissalType: dismissal,
      outPlayerId,
      fielderId: needsFielder ? fielderId : null,
      isWide: fromExtra === 'wd',
      isNoBall: fromExtra === 'nb',
      ...(dismissal === 'run_out' ? { runoutExtraRuns: runs } : {}),
      ...(!countBall ? { dontCountBall: true } : {}),
    });
  }

  const subtitleHow = freeHit
    ? 'Free hit — only dismissals allowed on a free hit.'
    : fromExtra === 'wd'
      ? 'Wicket off a wide.'
      : fromExtra === 'nb'
        ? 'Wicket off a no-ball.'
        : howMeta || 'How was the batter out?';

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      {step === 'how' ? (
        <>
          <DialogHeader>
            <DialogTitle>How Was He Out?</DialogTitle>
            <DialogDescription>{subtitleHow}</DialogDescription>
          </DialogHeader>

          <DialogBody>
            {freeHit ? (
              <p className="border-danger/45 bg-danger/12 text-danger-soft rounded-field border px-3 py-2 text-2xs font-semibold">
                Free hit — only a run out (or Mankad) counts. Everything else is dimmed.
              </p>
            ) : null}

            {isError ? (
              <ErrorState
                title="Couldn’t Load Dismissals"
                description="Wicket types come from the server."
                onRetry={() => void refetch()}
              />
            ) : isLoading && dismissals.length === 0 ? (
              <div className="grid grid-cols-3 gap-2" aria-busy="true" aria-label="Loading Dismissals">
                <Skeleton className="min-h-13 rounded-field" />
                <Skeleton className="min-h-13 rounded-field" />
                <Skeleton className="min-h-13 rounded-field" />
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {dismissals.map((item) => {
                  const blocked = freeHit && !item.valid_on_free_hit;
                  const on = dismissal === item.value;
                  return (
                    <Chip
                      size="lg"
                      selected={on}
                      wrap
                      className="px-2"
                      key={item.value}
                      disabled={blocked || isLoading}
                      onClick={() => pickHow(item.value)}
                    >
                      {formatDismissalLabel(item.label)}
                    </Chip>
                  );
                })}
              </div>
            )}

            <div className="text-dim flex gap-2 text-2xs leading-relaxed">
              <InfoIcon size="2xs" className="text-dim mt-0.5 shrink-0" />
              <span>
                On a free hit or an illegal ball the grid dims everything the laws don&apos;t allow — the scorer
                can&apos;t record an impossible dismissal.
              </span>
            </div>
          </DialogBody>

          <DialogFooter>
            <Button variant="danger" size="md" disabled={!canContinue} onClick={goDetail}>
              {dismissal ? `Continue · ${labelFor(dismissal)}` : 'Continue'}
            </Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <DialogHeader>
            <DialogTitle>{dismissal ? labelFor(dismissal) : 'Wicket'}</DialogTitle>
            <DialogDescription>{detailMeta}</DialogDescription>
          </DialogHeader>

          <Form density="compact" onSubmit={(e) => e.preventDefault()}>
            <DialogBody>
              <Field label="Who Is Out" required>
                <ChoiceCardGroup label="Who is out" className="flex gap-2">
                  {(
                    [
                      ['striker', striker, 'Striker'],
                      ['nonStriker', nonStriker, 'Non-Striker'],
                    ] as const
                  ).map(([key, batter, label]) => {
                    if (!batter) return null;
                    const lockedOut = dismissal != null && !allowsEitherEnd(dismissal) && key !== 'striker';
                    const lockedMankad = dismissal === 'mankad' && key !== 'nonStriker';
                    const on = whoIsOut === key;
                    return (
                      <ChoiceCard
                        key={key}
                        tone="danger"
                        selected={on}
                        disabled={lockedOut || lockedMankad}
                        onClick={() => setWhoIsOut(key)}
                        className="min-w-0 flex-1 px-2.5 py-2"
                      >
                        <span
                          className={cn(
                            'type-overline mb-0.5 flex items-center gap-1.5',
                            on ? 'text-danger-text' : 'text-dim'
                          )}
                        >
                          {on ? <span className="bg-danger inline-block h-1.5 w-1.5 rounded-full" /> : null}
                          {label}
                        </span>
                        <span className="block truncate text-body-sm font-bold text-ink">
                          {batter.name}{' '}
                          <span className="type-stat text-muted text-3xs">
                            {batter.runs ?? 0}({batter.balls ?? 0})
                          </span>
                        </span>
                      </ChoiceCard>
                    );
                  })}
                </ChoiceCardGroup>
              </Field>

              {needsFielder ? (
                <Field label={fielderHeading(dismissal)} required>
                  {fielders.length === 0 ? (
                    <EmptyState
                      size="sm"
                      framed
                      title="No Bowling XI Loaded"
                      description="The catch or run out cannot be filed yet."
                    />
                  ) : (
                    <ListGroup className="max-h-55 overflow-y-auto">
                      {fielders.map((p) => (
                        <ListRow
                          key={p.id}
                          selected={fielderId === p.id}
                          onClick={() => setFielderId(p.id)}
                          leading={<Avatar name={p.name} size="sm" />}
                          title={p.name}
                          subtitle={p.role || 'Fielder'}
                        />
                      ))}
                    </ListGroup>
                  )}
                </Field>
              ) : null}

              {/* Only a run out can complete runs before the wicket (sent as runout_extra_runs). */}
              {dismissal === 'run_out' ? (
                <Field label="Runs Completed">
                  <div className="grid grid-cols-4 gap-2">
                    {[0, 1, 2, 3].map((n) => (
                      <Chip size="lg" selected={runs === n} className="font-mono" key={n} onClick={() => setRuns(n)}>
                        {n}
                      </Chip>
                    ))}
                  </div>
                </Field>
              ) : null}

              <SwitchRow
                boxed
                id={countBallId}
                label="Count This Ball"
                description={<>Off for a dismissal that didn&apos;t come off a legal delivery</>}
                checked={countBall}
                onCheckedChange={setCountBall}
              />
            </DialogBody>
          </Form>

          <DialogFooter>
            <Button variant="secondary" size="md" onClick={() => setStep('how')}>
              Back
            </Button>
            <Button variant="danger" size="md" disabled={!canRecord} onClick={commit}>
              Record the Wicket
            </Button>
          </DialogFooter>
        </>
      )}
    </BaseDialog>
  );
}

function allowsEitherEnd(dismissal: string): boolean {
  return (
    dismissal === 'run_out' ||
    dismissal === 'mankad' ||
    dismissal === 'retired_out' ||
    dismissal === 'retired' ||
    dismissal === 'retired_hurt' ||
    dismissal === 'obstructing_the_field' ||
    dismissal === 'timed_out'
  );
}

function fielderHeading(dismissal: string | null): string {
  if (dismissal === 'caught') return 'Caught By';
  if (dismissal === 'stumped') return 'Stumped By';
  if (dismissal === 'mankad') return 'Run Out By';
  return 'Fielder';
}

function formatDismissalLabel(label: string) {
  if (/retired\s*out/i.test(label)) {
    return (
      <span className="leading-tight">
        Retired
        <br />
        out
      </span>
    );
  }
  return label;
}
