import { useId, useState } from 'react';

import { useGetEnumsQuery } from '@/shared/api/enumsApi';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { enumOptions } from '@/shared/model/enums';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Form } from '@/shared/ui/Form';
import { Textarea } from '@/shared/ui/Input';
import { RadioGroup, RadioItem } from '@/shared/ui/RadioGroup';
import { ErrorState, Skeleton } from '@/shared/ui/states';
import { SwitchRow } from '@/shared/ui/Switch';

type EndMatchSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  oversDisplay: string | null;
  saving?: boolean | undefined;
  onConfirm: (payload: { cancelReason: string; cancelComments: string; cancelPointsAwardedEach: boolean }) => void;
};

/** Cancel Match follow-up — reason + comments (app EndMatchDialog contract). Typed confirm already ran in MatchActionMenu. */

export function EndMatchSheet({ open, onOpenChange, oversDisplay, saving = false, onConfirm }: EndMatchSheetProps) {
  const { data: enums, isLoading, isError, refetch } = useGetEnumsQuery(undefined, { skip: !open });
  const reasons = enumOptions(enums, 'match_end_reason');
  const [reason, setReason] = useState('');
  const [comments, setComments] = useState('');
  const [pointsEach, setPointsEach] = useState(false);
  const pointsEachId = useId();

  // Reset on open — render-time sync, not useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setReason(reasons[0]?.value ?? '');
      setComments('');
      setPointsEach(false);
    }
  }

  // Reasons load asynchronously — seed the default once they arrive while the
  // sheet is still open and nothing has been picked yet. Safe to set directly
  // during render: once `reason` is non-empty this condition is false.
  if (open && !reason && reasons.length > 0) {
    setReason(reasons[0]?.value ?? '');
  }

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>Cancel Match</DialogTitle>
        <DialogDescription>
          {oversDisplay ?? '0.0'} overs and the ball log are discarded. Pick why, then confirm.
        </DialogDescription>
      </DialogHeader>

      <Form
        id="end-match-form"
        density="compact"
        onSubmit={(e) => {
          e.preventDefault();
          if (!reason) return;
          onConfirm({
            cancelReason: reason,
            cancelComments: comments.trim(),
            cancelPointsAwardedEach: pointsEach,
          });
        }}
      >
        <DialogBody>
          {isError ? (
            <ErrorState title="Couldn’t Load Cancel Reasons" onRetry={() => void refetch()} />
          ) : isLoading && reasons.length === 0 ? (
            <Skeleton className="h-24 w-full rounded-field" />
          ) : (
            <Field label="Reason" required>
              <RadioGroup value={reason} onValueChange={setReason} aria-label="Reason" className="gap-1.5">
                {reasons.map((item) => (
                  <RadioItem key={item.value} value={item.value}>
                    {item.label}
                  </RadioItem>
                ))}
              </RadioGroup>
            </Field>
          )}

          <SwitchRow
            boxed
            id={pointsEachId}
            label="Award 1 point each"
            description={<>When the league needs a points split</>}
            checked={pointsEach}
            onCheckedChange={setPointsEach}
          />

          <Textarea
            label="Comments"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Ground unfit, both captains agreed…"
            className="min-h-15.5"
          />
        </DialogBody>
      </Form>

      <DialogFooter>
        <Button variant="secondary" size="md" disabled={saving} onClick={() => onOpenChange(false)}>
          Keep Scoring
        </Button>
        <Button type="submit" form="end-match-form" variant="danger" size="md" loading={saving} disabled={!reason}>
          Cancel Match
        </Button>
      </DialogFooter>
    </BaseDialog>
  );
}
