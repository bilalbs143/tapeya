import { useState } from 'react';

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

import { EXTRA_RUN_OPTIONS } from '../lib/extraRunOptions';
import type { UiBall } from '../lib/storeBallPayload';
import { computeWideBallEquation, wideBallSelectionToUiFields } from '../lib/wideBallExtras';

type WideBallSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (ball: Pick<UiBall, 'type' | 'extraRuns'>) => void;
};

export function WideBallSheet({ open, onOpenChange, onConfirm }: WideBallSheetProps) {
  const [extraRuns, setExtraRuns] = useState(0);
  const equation = computeWideBallEquation(extraRuns);

  function reset() {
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
        <DialogTitle>Wide</DialogTitle>
        <DialogDescription>Mandatory wide plus any extra runs taken.</DialogDescription>
      </DialogHeader>

      <DialogBody>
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
                WB+{runs}
              </Chip>
            );
          })}
        </div>
        <p className="text-muted text-center text-2xs leading-snug">{equation.text}</p>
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
          onClick={() => {
            onConfirm(wideBallSelectionToUiFields(extraRuns));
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
