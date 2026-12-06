import { useState } from 'react';

import { useNoBallOptions } from '@/shared/api/enumsApi';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Button } from '@/shared/ui/Button';
import { Chip } from '@/shared/ui/Chip';
import { ErrorState, Skeleton } from '@/shared/ui/states';

import { EXTRA_RUN_OPTIONS } from '../lib/extraRunOptions';
import { computeNoBallEquation, noBallSelectionToUiFields } from '../lib/noBallExtras';
import type { UiBall } from '../lib/storeBallPayload';

type NoBallSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (
    ball: Pick<
      UiBall,
      'type' | 'noBallType' | 'noBallRunsType' | 'runsOffBat' | 'extraRuns' | 'byeOnNoBall' | 'legByeOnNoBall'
    >
  ) => void;
};

export function NoBallSheet({ open, onOpenChange, onConfirm }: NoBallSheetProps) {
  const { typeOptions, runsTypeOptions, isLoading, isError, refetch } = useNoBallOptions();
  const [noBallType, setNoBallType] = useState<string | null>(null);
  const [noBallRunsType, setNoBallRunsType] = useState<string | null>(null);
  const [extraRuns, setExtraRuns] = useState(0);

  // Reset on open only — never key off option array identity (unstable refs loop).
  // Defaults fill in when enums arrive while open.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setExtraRuns(0);
      setNoBallType(typeOptions[0]?.value ?? null);
      setNoBallRunsType(runsTypeOptions[0]?.value ?? null);
    }
  }
  if (open && noBallType == null && typeOptions[0]) {
    setNoBallType(typeOptions[0].value);
  }
  if (open && noBallRunsType == null && runsTypeOptions[0]) {
    setNoBallRunsType(runsTypeOptions[0].value);
  }

  const equation = computeNoBallEquation(extraRuns);
  const enumsReady = typeOptions.length > 0 && runsTypeOptions.length > 0;
  const canContinue = enumsReady && Boolean(noBallType && noBallRunsType);

  function reset() {
    setNoBallType(null);
    setNoBallRunsType(null);
    setExtraRuns(0);
  }

  return (
    <BaseDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogHeader>
        <DialogTitle>No Ball</DialogTitle>
        <DialogDescription>Type and runs are prefilled. Change them if needed.</DialogDescription>
      </DialogHeader>

      <DialogBody>
        {isError ? (
          <ErrorState
            title="Couldn’t Load No-Ball Options"
            description="Types come from the server."
            onRetry={() => void refetch()}
          />
        ) : isLoading && !enumsReady ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading No-Ball Options">
            <Skeleton className="h-10 w-full rounded-panel" />
            <Skeleton className="h-10 w-full rounded-panel" />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {typeOptions.map((opt) => {
                const selected = noBallType === opt.value;
                return (
                  <Chip size="lg" selected={selected} key={opt.value} onClick={() => setNoBallType(opt.value)}>
                    {opt.label}
                  </Chip>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              {runsTypeOptions.map((opt) => {
                const selected = noBallRunsType === opt.value;
                return (
                  <Chip size="lg" selected={selected} key={opt.value} onClick={() => setNoBallRunsType(opt.value)}>
                    {opt.label}
                  </Chip>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              {EXTRA_RUN_OPTIONS.map((runs) => {
                const selected = extraRuns === runs;
                return (
                  <Chip
                    size="lg"
                    selected={selected}
                    className="font-mono min-w-14"
                    key={runs}
                    onClick={() => setExtraRuns(runs)}
                  >
                    NB+{runs}
                  </Chip>
                );
              })}
            </div>
            <p className="text-muted text-center text-2xs leading-snug">{equation.text}</p>
          </>
        )}
      </DialogBody>

      <DialogFooter>
        <Button
          variant="secondary"
          onClick={() => {
            reset();
            onOpenChange(false);
          }}
        >
          Cancel
        </Button>
        <Button
          disabled={!canContinue}
          onClick={() => {
            if (!noBallType || !noBallRunsType) return;
            onConfirm(
              noBallSelectionToUiFields({
                extraRuns,
                noBallType,
                noBallRunsType,
              })
            );
            reset();
            onOpenChange(false);
          }}
        >
          Confirm
        </Button>
      </DialogFooter>
    </BaseDialog>
  );
}
