import { useId, useState } from 'react';

import { useDismissalOptions } from '@/shared/api/enumsApi';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { dismissalAllowed, type DismissalOption, enumOptions } from '@/shared/model/enums';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { Chip } from '@/shared/ui/Chip';
import { ChoiceCard, ChoiceCardGroup } from '@/shared/ui/ChoiceCard';
import { Field } from '@/shared/ui/Field';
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
  runoutRunType?: string | undefined;
  battersCrossed?: boolean | undefined;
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
  /** Dismissal already chosen elsewhere (Retired Hurt from the overflow) — opens on the detail step. */
  preset?: string | null | undefined;
  striker: BatterFace | null;
  nonStriker: BatterFace | null;
  fielders: FielderFace[];
  bowlerName?: string | null | undefined;
  overNumber?: number | undefined;
  ballInOver?: number | undefined;
  onConfirm: (choice: WicketChoice) => void;
};

/** Can happen before the ball is bowled, so by default they don't use one up. */
const BETWEEN_BALLS = new Set(['mankad', 'timed_out', 'retired', 'retired_hurt']);
/** Dismissals where only the scorer knows whether a ball was bowled. */
const COUNT_CHOICE = new Set([...BETWEEN_BALLS, 'obstructing_the_field']);

/** How-out grid, then detail (who / fielder / runs / count ball). Summary after Record. */

export function WicketSheet({
  open,
  onOpenChange,
  freeHit,
  fromExtra = null,
  preset = null,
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
  const [runsType, setRunsType] = useState('from_bat');
  const [crossed, setCrossed] = useState(false);
  const [countBall, setCountBall] = useState(true);
  const crossedId = useId();
  const countBallId = useId();
  const { options: dismissals, enums, isLoading, isError, refetch } = useDismissalOptions();

  // Reset when sheet opens or illegal-ball context changes — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(false);
  const [prevFromExtra, setPrevFromExtra] = useState(fromExtra);
  if (open !== prevOpen || fromExtra !== prevFromExtra) {
    setPrevOpen(open);
    setPrevFromExtra(fromExtra);
    if (open) {
      setStep(preset ? 'detail' : 'how');
      setDismissal(preset);
      resetDetail(preset);
    }
  }

  const needsFielder = dismissal != null && dismissalNeedsFielder(dismissal, enums);
  const eitherEnd = dismissal != null && allowsEitherEnd(dismissal);
  const runsTypes = enumOptions(enums, 'no_ball_runs_type');
  const labelFor = (value: string) => dismissals.find((d) => d.value === value)?.label ?? value;

  const howMeta = [
    overNumber != null ? `Over ${overNumber}` : null,
    ballInOver != null ? `Ball ${ballInOver}` : null,
    striker?.name ? `${striker.name} on strike` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const selectedDismissal = dismissal != null ? dismissals.find((d) => d.value === dismissal) : undefined;
  const detailMeta =
    bowlerName && selectedDismissal?.counts_as_bowler_wicket
      ? `Credited to ${bowlerName}`
      : `Who's out${needsFielder ? ', who fielded' : ''}${dismissal === 'run_out' ? ', runs' : ''}`;

  const allowed = (option: DismissalOption) => dismissalAllowed(option, { freeHit, extra: fromExtra });
  const canContinue = selectedDismissal != null && allowed(selectedDismissal);
  // Every other dismissal comes off a bowled ball, and a wide or no-ball never counts.
  const canChooseCount = fromExtra == null && dismissal != null && COUNT_CHOICE.has(dismissal);
  const canPickRunsType = dismissal === 'run_out' && runs > 0 && fromExtra !== 'wd';
  const canRecord = dismissal != null && (!needsFielder || fielderId != null);

  function pickHow(value: string) {
    const option = dismissals.find((d) => d.value === value);
    if (!option || !allowed(option)) return;
    setDismissal(value);
  }

  function goDetail() {
    if (!dismissal) return;
    resetDetail(dismissal);
    setStep('detail');
  }

  function resetDetail(value: string | null) {
    setWhoIsOut(value === 'mankad' ? 'nonStriker' : 'striker');
    setFielderId(null);
    setRuns(0);
    setRunsType('from_bat');
    setCrossed(false);
    setCountBall(value == null || !BETWEEN_BALLS.has(value));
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
      ...(dismissal === 'run_out' ? { runoutExtraRuns: runs, battersCrossed: crossed } : {}),
      ...(canPickRunsType ? { runoutRunType: runsType } : {}),
      ...(canChooseCount ? { dontCountBall: !countBall } : {}),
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
            <DialogTitle>How Out?</DialogTitle>
            <DialogDescription>{subtitleHow}</DialogDescription>
          </DialogHeader>

          <DialogBody>
            {freeHit ? (
              <p className="border-danger/45 bg-danger/12 text-danger-soft rounded-field border px-3 py-2 text-2xs font-semibold">
                Free hit — the batter can’t be bowled, caught, LBW, stumped or hit wicket.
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
                  const blocked = !allowed(item);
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
                      {item.label}
                    </Chip>
                  );
                })}
              </div>
            )}

            <div className="text-dim flex gap-2 text-2xs leading-relaxed">
              <InfoIcon size="2xs" className="text-dim mt-0.5 shrink-0" />
              <span>On a free hit or illegal ball, only dismissals the laws allow stay active.</span>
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

          <DialogForm
            onSubmit={(e) => {
              e.preventDefault();
              commit();
            }}
          >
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
                    <ListGroup>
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
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <Chip size="lg" selected={runs === n} className="font-mono" key={n} onClick={() => setRuns(n)}>
                        {n}
                      </Chip>
                    ))}
                  </div>
                  {fromExtra ? (
                    <p className="text-dim text-2xs">
                      The {fromExtra === 'wd' ? 'wide' : 'no-ball'} run is added for you. Pick only the runs they ran.
                    </p>
                  ) : null}
                </Field>
              ) : null}

              {canPickRunsType ? (
                <Field label="Runs Came From">
                  <div className="grid grid-cols-3 gap-2">
                    {runsTypes.map((opt) => (
                      <Chip
                        size="lg"
                        wrap
                        selected={runsType === opt.value}
                        key={opt.value}
                        onClick={() => setRunsType(opt.value)}
                      >
                        {opt.label}
                      </Chip>
                    ))}
                  </div>
                </Field>
              ) : null}

              {dismissal === 'run_out' ? (
                <SwitchRow
                  boxed
                  id={crossedId}
                  label="Batters Had Crossed"
                  description="On the run they didn’t finish. Decides who faces next."
                  checked={crossed}
                  onCheckedChange={setCrossed}
                />
              ) : null}

              {canChooseCount ? (
                <SwitchRow
                  boxed
                  id={countBallId}
                  label="Count This Ball"
                  description="Off when no ball was bowled."
                  checked={countBall}
                  onCheckedChange={setCountBall}
                />
              ) : null}
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => (preset ? onOpenChange(false) : setStep('how'))}
              >
                {preset ? 'Cancel' : 'Back'}
              </Button>
              <Button type="submit" variant="danger" size="md" disabled={!canRecord}>
                {dismissal === 'retired_hurt' ? 'Retire the Batter' : 'Record the Wicket'}
              </Button>
            </DialogFooter>
          </DialogForm>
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
