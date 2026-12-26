import { useState } from 'react';

import { useExtraTypeOptions, useGetEnumsQuery } from '@/shared/api/enumsApi';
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
import { Chip } from '@/shared/ui/Chip';
import { Field } from '@/shared/ui/Field';
import { ChevronRightIcon } from '@/shared/ui/icons';
import { ErrorState, Skeleton } from '@/shared/ui/states';

import type { BallLogEntry } from '../lib/ballLog';
import type { EditBallExtra, EditBallFormPatch } from '../lib/editBallPayload';
import { CustomRunsDialog } from './CustomRunsDialog';

const RUNS = [0, 1, 2, 3, 4, 6] as const;

/** API `bye` → edit-form `b` (UpdateBallRequest uses is_bye). */

function apiExtraToEdit(value: string): EditBallExtra | undefined {
  if (value === 'bye') return 'b';
  if (value === 'wd' || value === 'nb' || value === 'lb') return value;
  return undefined;
}

function runsLabel(entry: BallLogEntry, extra: EditBallExtra): string {
  if (entry.kind === 'penalty') return 'Penalty Runs';
  if (entry.kind === 'additional_runs') return 'Additional Runs';
  if (extra === 'wd') return 'Runs on Top of the Wide';
  if (extra === 'nb') return 'Runs on Top of the No-Ball';
  if (extra === 'b') return 'Byes';
  if (extra === 'lb') return 'Leg Byes';
  return 'Runs off the Bat';
}

type EditBallSheetProps = {
  entry: BallLogEntry | null;
  overNo: number | null;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: EditBallFormPatch) => void;
  saving?: boolean | undefined;
};

/** Wickets aren't editable here (delete + re-score); + opens custom runs; shot area names the wagon zone from GET /enums → shot_position. */

export function EditBallSheet({ entry, overNo, onOpenChange, onSave, saving }: EditBallSheetProps) {
  // Closed sheet — bail before hooks. Form keyed on `entry.id` remounts per ball (no sync effect).
  if (!entry) return null;

  return (
    <EditBallForm
      key={entry.id}
      entry={entry}
      overNo={overNo}
      onOpenChange={onOpenChange}
      onSave={onSave}
      saving={saving}
    />
  );
}

type EditBallFormProps = {
  entry: BallLogEntry;
  overNo: number | null;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: EditBallFormPatch) => void;
  saving?: boolean | undefined;
};

function EditBallForm({ entry, overNo, onOpenChange, onSave, saving }: EditBallFormProps) {
  const [runs, setRuns] = useState(entry.runs);
  const [extra, setExtra] = useState<EditBallExtra>(entry.extra);
  const [zone, setZone] = useState<string | null>(entry.zone);
  const [customOpen, setCustomOpen] = useState(false);
  const [pickingZone, setPickingZone] = useState(false);
  const { data: enums, isLoading, isError, refetch } = useGetEnumsQuery();
  const { options: extraTypes } = useExtraTypeOptions();
  const zones = enumOptions(enums, 'shot_position');
  const extras: Array<[EditBallExtra, string]> = [
    [null, 'NONE'],
    ...extraTypes.flatMap((option): Array<[EditBallExtra, string]> => {
      const value = apiExtraToEdit(option.value);
      return value != null ? [[value, option.short_label]] : [];
    }),
  ];

  const ballRef =
    overNo != null && entry.ballInOver != null
      ? `${overNo}.${entry.ballInOver}`
      : overNo != null
        ? String(overNo)
        : String(entry.overNumber + 1);
  const zoneLabel = zone ? (zones.find((z) => z.value === zone)?.label ?? String(zone).replace(/_/g, ' ')) : 'Not Set';
  const customSelected = !(RUNS as readonly number[]).includes(runs);
  const penaltyLocked = entry.kind === 'penalty' || entry.kind === 'additional_runs';

  // Zero byes or a zero award would turn the entry into a plain dot ball.
  const needsRuns = penaltyLocked || extra === 'b' || extra === 'lb';

  function commit() {
    if (needsRuns && runs === 0) return;
    onSave({ runs, extra: penaltyLocked ? entry.extra : extra, zone });
  }

  return (
    <>
      <BaseDialog open onOpenChange={onOpenChange} showClose>
        <DialogHeader>
          <DialogTitle>Edit Ball</DialogTitle>
          <DialogDescription>
            {entry.by ? `${entry.by}${entry.on ? ` to ${entry.on}` : ''} · ` : ''}Ball {ballRef}
          </DialogDescription>
        </DialogHeader>

        <DialogForm
          onSubmit={(e) => {
            e.preventDefault();
            commit();
          }}
        >
          <DialogBody>
            <Field label={runsLabel(entry, extra)} required>
              <div className="grid grid-cols-4 gap-2">
                {RUNS.map((r) => (
                  <Chip
                    size="lg"
                    selected={runs === r && !customSelected}
                    className="font-mono"
                    key={r}
                    onClick={() => setRuns(r)}
                  >
                    {r}
                  </Chip>
                ))}
                <Chip
                  size="lg"
                  selected={customSelected}
                  className="font-mono"
                  onClick={() => {
                    setCustomOpen(true);
                  }}
                >
                  {customSelected ? runs : '+'}
                </Chip>
                <button
                  type="button"
                  disabled
                  title="Delete This Ball and Re-Score the Wicket"
                  className="type-overline border-danger/45 text-danger grid min-h-11 place-items-center rounded-icon border opacity-70"
                >
                  Wkt
                </button>
              </div>
            </Field>

            {!penaltyLocked ? (
              <Field label="Extra">
                <div className="flex flex-wrap gap-1.5">
                  {extras.map(([value, label]) => {
                    const on = extra === value;
                    return (
                      <Chip
                        size="lg"
                        selected={on}
                        className="font-mono uppercase"
                        key={label}
                        onClick={() => setExtra(value)}
                      >
                        {label}
                      </Chip>
                    );
                  })}
                </div>
              </Field>
            ) : null}

            <Field label="Shot Area">
              {isLoading ? (
                <Skeleton className="h-11 w-full rounded-icon" />
              ) : isError ? (
                <ErrorState title="Couldn't Load Shot Zones" onRetry={() => void refetch()} />
              ) : pickingZone ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {zones.map((z) => (
                    <Chip
                      size="lg"
                      selected={zone === z.value}
                      key={z.value}
                      onClick={() => {
                        setZone(z.value);
                        setPickingZone(false);
                      }}
                    >
                      {z.label}
                    </Chip>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setZone(null);
                      setPickingZone(false);
                    }}
                    className="border-border-subtle text-muted focus-visible:outline-brand col-span-2 flex min-h-11 items-center justify-center rounded-icon border text-2xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Clear zone
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPickingZone(true)}
                  className="border-border-subtle bg-surface text-body focus-visible:outline-brand flex min-h-11 w-full items-center rounded-icon border px-3.5 text-2xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <span className="flex-1 text-left capitalize">{zoneLabel}</span>
                  <ChevronRightIcon size="xs" className="text-dim shrink-0" aria-hidden />
                </button>
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" size="md" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="md" disabled={Boolean(saving) || (needsRuns && runs === 0)}>
              Save Ball
            </Button>
          </DialogFooter>
        </DialogForm>
      </BaseDialog>

      <CustomRunsDialog
        open={customOpen}
        onOpenChange={setCustomOpen}
        initialRuns={customSelected ? runs : null}
        confirmLabel={() => 'Apply'}
        onConfirm={setRuns}
      />
    </>
  );
}
