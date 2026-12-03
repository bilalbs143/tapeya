import { useMemo, useState } from 'react';

import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/plural';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { ChoiceCard, ChoiceCardGroup } from '@/shared/ui/ChoiceCard';
import { CheckIcon, InfoIcon } from '@/shared/ui/icons';
import { SearchBar } from '@/shared/ui/SearchBar';
import { EmptyState } from '@/shared/ui/states';

import type { CreasePlayer, XiPlayer } from '../model/scoringSession';

export type CreaseNeeds = 'openers' | 'batter' | 'bowler';

type CreaseSetupSheetProps = {
  open: boolean;
  needs: CreaseNeeds;
  batters: XiPlayer[];
  bowlers: XiPlayer[];
  battingShort: string;
  bowlingShort: string;
  oversPerSide: number | null;
  /** Replaces the per-bowler overs cap note (e.g. the Super Over consecutive-overs rule). */
  bowlerRule?: string | null | undefined;
  /** Super Over: lists are already narrowed to who may bat / bowl this round. */
  isSuperOver?: boolean | undefined;
  /** Survivor at the crease when replacing a batter. */
  stays?: CreasePlayer | null | undefined;
  staysOnStrike?: boolean | undefined;
  dismissible?: boolean | undefined;
  saving: boolean;
  onDismiss?: (() => void) | undefined;
  onSave: (patch: { nextBatterId?: number; nextNonStrikerId?: number; nextBowlerId?: number }) => void;
};

type PickSlot = 'striker' | 'nonStriker' | 'bowler';

/** Header rows run the full sheet width: `-mr-7` cancels the header's `pr-12` close-button gutter back to the 20px edge. */
const HEADER_ROW = 'mt-2 -mr-7';

/** Squad search, on-strike / non-striker slot chips, Pick badges. Remount via `key` on open/needs so pick state resets without an effect. */

export function CreaseSetupSheet({
  open,
  needs,
  batters,
  bowlers,
  battingShort,
  bowlingShort,
  oversPerSide,
  bowlerRule = null,
  isSuperOver = false,
  stays = null,
  staysOnStrike = false,
  dismissible = false,
  saving,
  onDismiss,
  onSave,
}: CreaseSetupSheetProps) {
  const [strikerId, setStrikerId] = useState<number | null>(null);
  const [nonStrikerId, setNonStrikerId] = useState<number | null>(null);
  const [bowlerId, setBowlerId] = useState<number | null>(null);
  const [slot, setSlot] = useState<PickSlot>(needs === 'bowler' ? 'bowler' : 'striker');
  const [query, setQuery] = useState('');

  const maxBowlerOvers = Math.max(1, Math.floor((oversPerSide ?? 20) / 5));
  const squad = needs === 'bowler' ? bowlers : batters;
  const availableCount = squad.length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return squad;
    return squad.filter((p) => p.name.toLowerCase().includes(q));
  }, [squad, query]);

  const striker = batters.find((p) => p.id === strikerId) ?? null;
  const nonStriker = batters.find((p) => p.id === nonStrikerId) ?? null;
  const bowler = bowlers.find((p) => p.id === bowlerId) ?? null;

  const valid =
    needs === 'openers'
      ? strikerId != null && nonStrikerId != null && strikerId !== nonStrikerId
      : needs === 'batter'
        ? strikerId != null
        : bowlerId != null;

  const title = needs === 'openers' ? 'Select Batsman' : needs === 'batter' ? 'Replace Batsman' : 'Select Bowler';

  const subtitle =
    needs === 'batter'
      ? `${battingShort} · ${isSuperOver ? 'Super Over · ' : ''}Replace at the Crease`
      : needs === 'bowler'
        ? `${bowlingShort} · ${bowlerRule ?? `Max ${plural(maxBowlerOvers, 'Over')} per Bowler`}`
        : isSuperOver
          ? `${battingShort} · Super Over · ${availableCount} Can Bat`
          : `${battingShort} · ${availableCount} in Playing XI`;

  const ctaLabel = (() => {
    if (needs === 'openers') {
      if (strikerId == null && nonStrikerId == null) return 'Pick Both Openers';
      if (strikerId == null || nonStrikerId == null) return 'Pick One More Batter';
      return 'Confirm Openers';
    }
    if (needs === 'bowler') return 'Start the Over';
    return 'Back to the Pad';
  })();

  function pick(player: XiPlayer) {
    if (needs === 'bowler') {
      setBowlerId(player.id);
      return;
    }
    if (needs === 'batter') {
      setStrikerId(player.id);
      return;
    }
    if (slot === 'striker') {
      setStrikerId(player.id);
      if (nonStrikerId == null) setSlot('nonStriker');
    } else {
      setNonStrikerId(player.id);
      if (strikerId == null) setSlot('striker');
    }
  }

  function submit() {
    if (!valid) return;
    if (needs === 'openers' && strikerId != null && nonStrikerId != null) {
      onSave({ nextBatterId: strikerId, nextNonStrikerId: nonStrikerId });
      return;
    }
    if (needs === 'batter' && strikerId != null) {
      onSave({ nextBatterId: strikerId });
      return;
    }
    if (needs === 'bowler' && bowlerId != null) {
      onSave({ nextBowlerId: bowlerId });
    }
  }

  const emptyXi = squad.length === 0;

  return (
    <BaseDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && dismissible) onDismiss?.();
      }}
      showClose={dismissible}
      dismissible={dismissible}
      contentClassName="flex max-h-[88vh] flex-col gap-0 p-0"
    >
      <DialogHeader className="border-border-subtle shrink-0 border-b pb-3.5">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{subtitle}</DialogDescription>

        {needs === 'batter' ? (
          <div className={cn(HEADER_ROW, 'grid gap-2', stays ? 'grid-cols-2' : 'grid-cols-1')}>
            <div
              className={cn(
                'flex min-h-16 min-w-0 flex-col justify-center rounded-field border p-2.5',
                striker ? 'border-brand bg-brand/12' : 'border-brand bg-surface border-dashed'
              )}
            >
              <p className="type-overline text-brand-text truncate">
                New · {stays && staysOnStrike ? 'Non-Striker' : 'On Strike'}
              </p>
              <p className={cn('truncate text-body-sm font-bold', striker ? 'text-ink' : 'text-dim')}>
                {striker?.name || 'Pick Below'}
              </p>
            </div>
            {stays ? (
              <div className="border-border bg-surface flex min-h-16 min-w-0 flex-col justify-center rounded-field border p-2.5">
                <p className="type-overline text-dim truncate">{staysOnStrike ? 'On Strike' : 'Non-Striker'}</p>
                <p className="truncate text-body-sm font-bold text-ink">
                  {stays.name}{' '}
                  <span className="font-mono text-dim text-3xs font-semibold">
                    {stays.runs}({stays.balls})
                  </span>
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {needs === 'openers' ? (
          <ChoiceCardGroup label="Opening slot" className={cn(HEADER_ROW, 'grid grid-cols-2 gap-2')}>
            <SlotButton
              label="On Strike"
              name={striker?.name ?? null}
              active={slot === 'striker'}
              onClick={() => setSlot('striker')}
            />
            <SlotButton
              label="Non-Striker"
              name={nonStriker?.name ?? null}
              active={slot === 'nonStriker'}
              onClick={() => setSlot('nonStriker')}
            />
          </ChoiceCardGroup>
        ) : null}

        {needs === 'bowler' && bowler ? (
          <div
            className={cn(
              HEADER_ROW,
              'border-brand bg-brand/12 flex min-h-14.5 items-center gap-2.5 rounded-panel border px-3'
            )}
          >
            <Avatar name={bowler.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="type-overline text-brand-text">Bowling</p>
              <p className="truncate text-body-sm font-bold text-ink">{bowler.name}</p>
              <p className="font-mono text-dim text-3xs font-medium uppercase">
                {bowlerRule ? 'Super Over' : `0 of ${plural(maxBowlerOvers, 'over')}`}
              </p>
            </div>
          </div>
        ) : null}
      </DialogHeader>

      <DialogBody className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden px-0 pb-0 pt-2">
        <div className="px-5">
          <SearchBar value={query} onValueChange={setQuery} placeholder="Search the Squad" label="Search the Squad" />
        </div>

        <div className="type-overline text-dim flex items-center justify-between px-5 pt-3">
          <span>
            {needs === 'bowler' ? 'Fielding Squad' : needs === 'batter' ? 'Yet to Bat' : 'Batting Order · Squad'}
          </span>
          <span className="font-semibold">
            {needs === 'bowler' && !bowlerRule
              ? `Max ${plural(maxBowlerOvers, 'over')}`
              : `${availableCount} available`}
          </span>
        </div>

        {emptyXi ? (
          <p className="text-body px-5 py-6 text-body-sm" role="alert">
            {isSuperOver
              ? `No one is left who can ${needs === 'bowler' ? 'bowl' : 'bat'} in this Super Over — players ruled out by the last round are hidden.`
              : 'Playing XI is empty. Save the toss on a quick match, or declare the XI, before scoring.'}
          </p>
        ) : filtered.length === 0 ? (
          <EmptyState size="sm" title="No Match" description="No one in the squad matches that search." />
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
            {filtered.map((p) => {
              const takenAs =
                strikerId === p.id
                  ? 'Striker'
                  : nonStrikerId === p.id
                    ? 'Non-Striker'
                    : bowlerId === p.id
                      ? 'Bowling'
                      : null;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => pick(p)}
                    className={cn(
                      'focus-visible:outline-brand hover:bg-surface-raised flex min-h-14 w-full items-center gap-3 rounded-field px-2 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                      takenAs && 'bg-brand/12 hover:bg-brand/12'
                    )}
                  >
                    <Avatar name={p.name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-sm font-bold text-ink">{p.name}</span>
                      <span className="type-meta text-dim block">
                        {needs === 'bowler' && !bowlerRule ? `0 of ${plural(maxBowlerOvers, 'over')}` : 'In XI'}
                      </span>
                    </span>
                    {takenAs ? (
                      <span className="text-brand-text inline-flex shrink-0 items-center gap-1 px-2 text-body-sm font-semibold">
                        <CheckIcon size="xs" />
                        {takenAs}
                      </span>
                    ) : (
                      <span className="text-brand-text shrink-0 px-2 text-body-sm font-semibold">Pick</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {needs === 'batter' ? (
          <div className="text-muted mx-5 mb-1 flex gap-2 rounded-field px-3 py-3 text-2xs leading-relaxed">
            <InfoIcon size="2xs" className="text-dim mt-0.5 shrink-0" />
            <span>
              If the wicket fell on the last ball of the over, Select Bowler follows this sheet automatically — two
              prompts, never two dead ends.
            </span>
          </div>
        ) : null}

        {needs === 'bowler' ? (
          <p className="text-dim mx-5 mb-1 text-2xs leading-relaxed">
            {isSuperOver
              ? 'Pick from the fielding XI. No one bowls two overs in a row, and anyone ruled out by the last round is hidden.'
              : 'Pick from the fielding XI. Back-to-back overs and spell limits follow when the scorebook tracks them.'}
          </p>
        ) : null}
      </DialogBody>

      <DialogFooter>
        <Button
          size="md"
          variant={needs === 'bowler' || needs === 'batter' ? 'positive' : 'primary'}
          disabled={!valid || emptyXi}
          loading={saving}
          onClick={submit}
        >
          {ctaLabel}
        </Button>
      </DialogFooter>
    </BaseDialog>
  );
}

function SlotButton({
  label,
  name,
  active,
  onClick,
}: {
  label: string;
  name: string | null;
  active: boolean;
  onClick: () => void;
}) {
  const onStrikeSlot = /strike/i.test(label);

  return (
    <ChoiceCard
      selected={active}
      onClick={onClick}
      className={cn('min-h-16 p-2.5', !active && !name && 'border-dashed')}
    >
      <span className={cn('type-overline flex items-center gap-1', active ? 'text-brand-text' : 'text-dim')}>
        {active || (onStrikeSlot && name) ? (
          <span className={cn('h-1.5 w-1.5 rounded-full', onStrikeSlot ? 'bg-danger' : 'bg-brand')} />
        ) : null}
        {label}
      </span>
      <span className={cn('mt-0.5 block truncate text-body-sm font-bold', name ? 'text-ink' : 'text-dim')}>
        {name || 'Pick Below'}
      </span>
    </ChoiceCard>
  );
}
