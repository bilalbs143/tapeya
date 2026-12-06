import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { plural } from '@/shared/lib/plural';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { UndoIcon } from '@/shared/ui/icons';

import type { WicketSummaryModel } from '../lib/wicketSummary';
import type { useWicketSummary } from './useWicketSummary';

type WicketSummaryFlow = ReturnType<typeof useWicketSummary>;

type WicketSummaryBodyProps = {
  open: boolean;
  model: WicketSummaryModel;
  flow: WicketSummaryFlow;
  undoing: boolean;
  onUndo: () => void;
  onProceed: () => void;
};

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex-1 rounded-icon px-2 py-2.5 text-center">
      <p className="type-overline text-dim mb-1">{label}</p>
      <p className="font-mono text-body-sm font-bold text-ink">{value}</p>
    </div>
  );
}

/** Non-dismissible wicket sheet — Undo or Proceed only. */
export function WicketSummaryBody({ open, model, flow, undoing, onUndo, onProceed }: WicketSummaryBodyProps) {
  const { scoreHero, oversLine, partnershipValue, boundariesValue } = flow;

  return (
    <BaseDialog
      open={open}
      onOpenChange={() => {}}
      dismissible={false}
      showClose={false}
      shellClassName="overflow-hidden"
    >
      <div className="bg-danger px-5 pt-5 pb-4">
        <p className="type-overline mb-1.5 text-white/75">{model.chipLabel}</p>
        <p className="text-display-sm leading-none font-bold tracking-tight text-white">
          {model.battingShort} {scoreHero}
        </p>
        {oversLine ? (
          <p className="mt-1.5 font-mono text-2xs leading-normal font-semibold text-white/80">{oversLine}</p>
        ) : null}
        {model.chaseLine ? (
          <p className="mt-2 text-2xs leading-snug font-medium text-white/85">{model.chaseLine}</p>
        ) : null}
      </div>

      <DialogHeader className="sr-only">
        <DialogTitle>Wicket</DialogTitle>
        <DialogDescription>
          {model.batter.name} — {model.howLine}. Undo or proceed to pick the next batter.
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="pt-4">
        <div className="border-border-subtle flex items-center gap-3 rounded-panel border p-3.5">
          <Avatar name={model.batter.name} size="lg" className="h-11 w-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm leading-normal font-bold text-ink">{model.batter.name}</p>
            <p className="text-dim mt-0.5 truncate text-2xs leading-normal font-medium">{model.howLine}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-mono text-title leading-none font-bold text-ink">{model.batter.runs}</p>
            <p className="font-mono text-dim mt-0.5 text-3xs leading-normal font-semibold uppercase">
              {plural(model.batter.balls, 'ball')}
            </p>
          </div>
        </div>

        <div className="flex gap-1.5">
          {model.showFours || model.showSixes ? <MiniStat label="4s / 6s" value={boundariesValue ?? '0 / 0'} /> : null}
          {model.showStrikeRate ? <MiniStat label="SR" value={model.batter.strikeRate} /> : null}
          <MiniStat label="P'ship" value={partnershipValue ?? '0(0)'} />
        </div>
      </DialogBody>

      <DialogFooter>
        <Button
          variant="secondary"
          className="border-danger/50 text-danger-soft gap-1.5"
          disabled={undoing}
          loading={undoing}
          onClick={onUndo}
        >
          <UndoIcon size="2xs" />
          Undo
        </Button>
        <Button variant="positive" disabled={undoing} onClick={onProceed}>
          Proceed
        </Button>
      </DialogFooter>
    </BaseDialog>
  );
}
