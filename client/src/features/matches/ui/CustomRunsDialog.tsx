import { useState } from 'react';

import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';

const MAX_RUNS = 255;

type CustomRunsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefill when the dialog opens (empty when omitted). */
  initialRuns?: number | null | undefined;
  /** Primary button text for a given value, e.g. `Save 7` on the pad, `Apply` when editing a ball. */
  confirmLabel: (runs: number | null) => string;
  onConfirm: (runs: number) => void;
};

/** Runs outside the 0–6 buttons — shared by the scoring pad and Edit Ball. Enter submits. */
export function CustomRunsDialog({ open, onOpenChange, initialRuns, confirmLabel, onConfirm }: CustomRunsDialogProps) {
  const [value, setValue] = useState('');

  // Reset to the prefill each time it opens — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setValue(initialRuns != null ? String(initialRuns) : '');
  }

  const runs = value === '' ? null : Math.min(MAX_RUNS, Number(value));

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>Custom Runs</DialogTitle>
        <DialogDescription>Any value from 0 to {MAX_RUNS}.</DialogDescription>
      </DialogHeader>
      <DialogForm
        onSubmit={(event) => {
          event.preventDefault();
          if (runs == null) return;
          onConfirm(runs);
          onOpenChange(false);
        }}
      >
        <DialogBody>
          <Input
            label="Runs off the Bat"
            required
            inputMode="numeric"
            value={value}
            onChange={(event) => setValue(event.target.value.replace(/\D/g, '').slice(0, 3))}
            className="font-mono min-h-12 text-title font-bold"
          />
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={runs == null}>
            {confirmLabel(runs)}
          </Button>
        </DialogFooter>
      </DialogForm>
    </BaseDialog>
  );
}
