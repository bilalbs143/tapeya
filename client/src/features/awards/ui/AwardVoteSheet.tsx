import type { CSSProperties } from 'react';

import { BaseDialog, DialogBody, DialogDescription, DialogFooter, DialogTitle } from '@/shared/dialogs/BaseDialog';
import { Button } from '@/shared/ui/Button';
import { CheckIcon, ShareIcon } from '@/shared/ui/icons';

import { nomineeMeta } from '../lib/awardDisplay';
import type { AwardTheme } from '../model/schemas';
import { AwardSheen, AwardStage } from './AwardStage';
import { NomineePortrait } from './nominees/NomineePortrait';
import type { AwardVoteStep } from './useAwardVote';

type Props = {
  step: AwardVoteStep | null;
  theme: AwardTheme;
  /** Show + category colours: the sheet is portalled, so it can't inherit them from the page. */
  stageStyle: CSSProperties;
  /** Fan-vote categories this viewer can still vote in. */
  remaining: number;
  onConfirm: () => void;
  onClose: () => void;
  /** Close and open the next category still waiting for a vote. */
  onNext: () => void;
  /** Close and open the share sheet for this pick. */
  onShare: () => void;
};

/**
 * The whole vote in one sheet: check your pick, lock it in, then see it stamped. The player stays
 * put between the two, so the vote reads as one moment rather than two dialogs.
 */
export function AwardVoteSheet({ step, theme, stageStyle, remaining, onConfirm, onClose, onNext, onShare }: Props) {
  const sending = step?.phase === 'sending';
  return (
    <BaseDialog open={step != null} dismissible={!sending} showHandle onOpenChange={(open) => !open && onClose()}>
      {step ? (
        <>
          <DialogBody className="items-center pt-10 text-center">
            <div style={stageStyle} className="w-full">
              <AwardStage theme={theme} beams className="flex justify-center rounded-card py-5">
                <span className="relative w-32">
                  <span aria-hidden className="bg-award-glow absolute -inset-10" />
                  <NomineePortrait
                    nominee={step.nominee}
                    mark={step.phase === 'done' ? 'yours' : null}
                    priority
                    className="shadow-pop"
                  />
                  {step.phase === 'done' ? (
                    <span className="animate-award-pop bg-award-gold text-media-ink absolute -right-4 -bottom-3 grid h-12 w-12 place-items-center rounded-full">
                      <CheckIcon size="lg" />
                    </span>
                  ) : null}
                </span>
                <AwardSheen />
              </AwardStage>
            </div>
            <div className="flex flex-col items-center gap-1" aria-live="polite">
              <DialogTitle className="text-title font-bold tracking-tight">
                {step.phase === 'done' ? 'Vote Recorded' : 'Lock In Your Vote?'}
              </DialogTitle>
              <DialogDescription className="text-balance">
                {step.phase === 'done' ? (
                  <>
                    <Pick step={step} /> has your vote for {step.category.title}.{' '}
                    {remaining > 0
                      ? `${remaining} more ${remaining === 1 ? 'category' : 'categories'} to go.`
                      : 'Winners are announced after voting closes.'}
                  </>
                ) : (
                  <>
                    <Pick step={step} /> for {step.category.title}. You can&apos;t change your vote.
                  </>
                )}
              </DialogDescription>
              {step.phase !== 'done' && nomineeMeta(step.nominee) ? (
                <p className="type-meta text-muted">{nomineeMeta(step.nominee)}</p>
              ) : null}
            </div>
          </DialogBody>
          {step.phase === 'done' ? (
            <DialogFooter>
              <Button variant="secondary" onClick={onShare}>
                <ShareIcon size="xs" />
                Share Pick
              </Button>
              {remaining > 0 ? (
                <Button onClick={onNext}>Next Category</Button>
              ) : (
                <Button onClick={onClose}>Done</Button>
              )}
            </DialogFooter>
          ) : (
            <DialogFooter>
              <Button variant="secondary" onClick={onClose} disabled={sending}>
                Cancel
              </Button>
              <Button onClick={onConfirm} loading={sending}>
                Lock In Vote
              </Button>
            </DialogFooter>
          )}
        </>
      ) : null}
    </BaseDialog>
  );
}

function Pick({ step }: { step: AwardVoteStep }) {
  return <span className="text-ink font-semibold">{step.nominee.displayName}</span>;
}
