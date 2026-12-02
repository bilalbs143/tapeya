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
import { ChoiceCard, ChoiceCardGroup } from '@/shared/ui/ChoiceCard';
import { Field } from '@/shared/ui/Field';
import { Form } from '@/shared/ui/Form';
import { Textarea } from '@/shared/ui/Input';
import { RadioGroup, RadioItem } from '@/shared/ui/RadioGroup';

type DeclareResultSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  home: { id: number; short: string; name: string };
  away: { id: number; short: string; name: string };
  saving?: boolean | undefined;
  onConfirm: (payload: {
    declareResultType: 'award' | 'draw';
    winnerTeamId: number | null;
    declareResultNote: string | null;
  }) => void;
};

/** Declare Results — award a side or draw (app DeclareResultDialog contract, */

export function DeclareResultSheet({
  open,
  onOpenChange,
  home,
  away,
  saving = false,
  onConfirm,
}: DeclareResultSheetProps) {
  const [type, setType] = useState<'award' | 'draw' | null>(null);
  const [winnerId, setWinnerId] = useState<number | null>(null);
  const [note, setNote] = useState('');

  // Reset on open — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setType(null);
      setWinnerId(null);
      setNote('');
    }
  }

  const canApply = type === 'draw' || (type === 'award' && winnerId != null);

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>Declare Result</DialogTitle>
        <DialogDescription>
          For results scoring can&apos;t produce — a walkover, an awarded match, a washout with no play.
        </DialogDescription>
      </DialogHeader>

      <Form
        id="declare-result-form"
        density="compact"
        onSubmit={(e) => {
          e.preventDefault();
          if (!type || !canApply) return;
          onConfirm({
            declareResultType: type,
            winnerTeamId: type === 'award' ? winnerId : null,
            declareResultNote: note.trim() || null,
          });
        }}
      >
        <DialogBody>
          <Field label="How You Want to Proceed" required>
            <ChoiceCardGroup label="How you want to proceed" className="flex gap-2">
              <ChoiceCard
                selected={type === 'award'}
                className="flex flex-1 flex-col items-center justify-center text-center"
                onClick={() => {
                  setType('award');
                  setWinnerId(null);
                }}
              >
                <span className="text-body-sm font-bold text-ink">Award</span>
                <span className="type-meta text-muted mt-0.5">Pick a winner</span>
              </ChoiceCard>
              <ChoiceCard
                selected={type === 'draw'}
                className="flex flex-1 flex-col items-center justify-center text-center"
                onClick={() => {
                  setType('draw');
                  setWinnerId(null);
                }}
              >
                <span className="text-body-sm font-bold text-ink">Draw</span>
                <span className="type-meta text-muted mt-0.5">No winner</span>
              </ChoiceCard>
            </ChoiceCardGroup>
          </Field>

          {type === 'award' ? (
            <Field label="Winner" required>
              <RadioGroup
                value={winnerId == null ? '' : String(winnerId)}
                onValueChange={(v) => setWinnerId(Number(v))}
                aria-label="Winner"
                className="gap-1.5"
              >
                <RadioItem value={String(home.id)} description={home.name}>
                  {`${home.short} win`}
                </RadioItem>
                <RadioItem value={String(away.id)} description={away.name}>
                  {`${away.short} win`}
                </RadioItem>
              </RadioGroup>
            </Field>
          ) : null}

          {type === 'draw' ? (
            <p className="border-border-subtle bg-surface text-muted rounded-field border px-3 py-2.5 text-2xs leading-snug">
              This declares the match a <span className="font-semibold text-ink">draw</span>. It cannot be undone.
            </p>
          ) : null}

          {type ? (
            <Textarea
              label="Note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Walkover — away side unable to field…"
              className="min-h-15.5"
            />
          ) : null}
        </DialogBody>
      </Form>

      <DialogFooter>
        <Button
          type="submit"
          form="declare-result-form"
          variant="danger"
          size="md"
          disabled={!canApply}
          loading={saving}
        >
          Declare &amp; Close Match
        </Button>
      </DialogFooter>
    </BaseDialog>
  );
}
