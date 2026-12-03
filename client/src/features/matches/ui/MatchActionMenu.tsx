import { useState } from 'react';

import { BaseDialog, DialogBody, DialogDescription, DialogHeader, DialogTitle } from '@/shared/dialogs/BaseDialog';
import { confirm } from '@/shared/dialogs/helpers';
import { cn } from '@/shared/lib/cn';

export type MatchAdminAction =
  | 'change_squad'
  | 'change_keeper'
  | 'substitute'
  | 'penalty'
  | 'additional_runs'
  | 'revise_target'
  | 'add_break'
  | 'match_notes'
  | 'match_rules'
  | 'end_innings'
  | 'declare_result'
  | 'cancel_match'
  | 'finish_tie'
  | 'remove_super_over';

type MenuItem = [MatchAdminAction, string, string | null, 'danger' | null];

type MenuGroup = {
  label: string;
  danger?: boolean | undefined;
  items: MenuItem[];
};

const GROUPS: MenuGroup[] = [
  {
    label: 'Squad & people',
    items: [
      ['change_squad', 'Change Squad', null, null],
      ['change_keeper', 'Change Wicket Keeper', null, null],
      ['substitute', 'Substitute Player', null, null],
    ],
  },
  {
    label: 'Runs & target',
    items: [
      ['penalty', 'Give Penalty Runs', null, null],
      ['additional_runs', 'Add Additional Runs', null, null],
      ['revise_target', 'Revise Target', '2nd Innings Only', null],
    ],
  },
  {
    label: 'Record',
    items: [
      ['add_break', 'Add Breaks', null, null],
      ['match_notes', 'Match Notes', null, null],
      ['match_rules', 'Match Rules', null, null],
    ],
  },
  {
    label: 'Ends Something',
    danger: true,
    items: [
      ['end_innings', 'End Innings', null, 'danger'],
      ['declare_result', 'Declare Results', null, 'danger'],
      ['cancel_match', 'Cancel Match', null, 'danger'],
    ],
  },
];

/** Shown only while a Super Over is being played. */
const SUPER_OVER_GROUP: MenuGroup = {
  label: 'Super Over',
  danger: true,
  items: [
    ['finish_tie', 'End Super Over', 'Finish as Tie', 'danger'],
    ['remove_super_over', 'Remove Super Over', 'Before First Ball', 'danger'],
  ],
};

/** Actions that open a follow-up sheet (caller closes the menu first). */

const SHEET_ACTIONS = new Set<MatchAdminAction>([
  'penalty',
  'change_keeper',
  'add_break',
  'additional_runs',
  'match_notes',
  'match_rules',
  'declare_result',
  'revise_target',
  'end_innings',
  'substitute',
  'change_squad',
  'cancel_match',
]);

type MatchActionMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  homeShort: string;
  awayShort: string;
  scoreLine: string;
  oversDisplay: string | null;
  locked: boolean;
  secondInnings: boolean;
  hasSquad: boolean;
  /** Set while a Super Over is being played; `canRemove` until its first ball, `canFinishTie` unless round 1 is forced. */
  superOver?: { canRemove: boolean; canFinishTie: boolean } | null | undefined;
  tournamentShort?: string | null | undefined;
  onAction: (action: MatchAdminAction) => void;
};

/** Greys out when complete; hidden for non-operators (caller). */

export function MatchActionMenu({
  open,
  onOpenChange,
  homeShort,
  awayShort,
  scoreLine,
  oversDisplay,
  locked,
  secondInnings,
  hasSquad,
  superOver = null,
  tournamentShort = null,
  onAction,
}: MatchActionMenuProps) {
  const groups = superOver ? [...GROUPS, SUPER_OVER_GROUP] : GROUPS;
  const [busy, setBusy] = useState(false);

  async function select(code: MatchAdminAction) {
    if (locked || busy) return;

    const confirmation = CONFIRMED_ACTIONS[code]?.(oversDisplay, tournamentShort);
    if (confirmation) {
      setBusy(true);
      try {
        const ok = await confirm({ ...confirmation, tone: 'danger' });
        if (ok) {
          onOpenChange(false);
          onAction(code);
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (SHEET_ACTIONS.has(code)) {
      onOpenChange(false);
      onAction(code);
    }
  }

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange} contentClassName="flex max-h-[88vh] flex-col gap-0 p-0">
      <DialogHeader className="border-border-subtle shrink-0 border-b">
        <DialogTitle>Action</DialogTitle>
        <DialogDescription>
          {homeShort} vs {awayShort} · {scoreLine || '—'} · {oversDisplay ?? '0.0'} OVERS · you are the operator
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="min-h-0 flex-1 overflow-y-auto pb-2">
        {groups.map((g) => (
          <div key={g.label} className="mb-2.5">
            <p className={cn('type-overline mb-1.5', g.danger ? 'text-danger-soft' : 'text-dim')}>{g.label}</p>
            <div
              className={cn(
                'border-border-subtle bg-surface overflow-hidden rounded-panel border',
                g.danger && 'border-danger/40',
                locked && 'opacity-40'
              )}
            >
              {g.items.map(([code, label, note, tone], i) => {
                const disabled =
                  locked ||
                  (code === 'revise_target' && !secondInnings) ||
                  (code === 'change_keeper' && !hasSquad) ||
                  (code === 'substitute' && !hasSquad) ||
                  (code === 'remove_super_over' && !superOver?.canRemove) ||
                  (code === 'finish_tie' && !superOver?.canFinishTie);
                const last = i === g.items.length - 1;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={disabled}
                    onClick={() => void select(code)}
                    className={cn(
                      'focus-visible:outline-brand flex min-h-11 w-full items-center px-3.5 text-left hover:bg-surface-raised focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:opacity-50 disabled:hover:bg-transparent',
                      !last && 'border-border-subtle border-b'
                    )}
                  >
                    <span
                      className={cn(
                        'flex-1 text-2xs leading-normal',
                        tone === 'danger' ? 'font-bold text-danger-soft' : 'font-semibold text-ink',
                        disabled && code === 'revise_target' && 'text-muted'
                      )}
                    >
                      {label}
                    </span>
                    {note ? (
                      <span className="type-overline bg-page-deep text-dim shrink-0 rounded-chip px-1.5 py-0.5">
                        {note}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </DialogBody>

      <p className="text-dim shrink-0 px-5 pb-5 text-2xs leading-relaxed">
        Every item here greys out the moment the match is complete, and the whole menu is hidden for anyone who
        can&apos;t operate.
      </p>
    </BaseDialog>
  );
}

type Confirmation = { title: string; message: string; confirmLabel: string; cancelLabel: string };

/** Actions that ask before they run (no follow-up sheet). */
const CONFIRMED_ACTIONS: Partial<
  Record<MatchAdminAction, (oversDisplay: string | null, tournamentShort: string | null | undefined) => Confirmation>
> = {
  cancel_match: (oversDisplay, tournamentShort) => ({
    title: 'Cancel This Match?',
    message: cancelDescription(oversDisplay, tournamentShort),
    confirmLabel: 'Cancel Match',
    cancelLabel: 'Keep',
  }),
  finish_tie: () => ({
    title: 'End the Super Over?',
    message:
      'The match finishes as a tie. The Super Over stays on the scorecard, marked abandoned. This cannot be undone.',
    confirmLabel: 'Finish as Tie',
    cancelLabel: 'Keep Playing',
  }),
  remove_super_over: () => ({
    title: 'Remove the Super Over?',
    message: 'Its setup is discarded and you go back to the tie decision.',
    confirmLabel: 'Remove',
    cancelLabel: 'Keep',
  }),
};

function cancelDescription(oversDisplay: string | null, tournamentShort: string | null | undefined) {
  const overs = oversDisplay ?? '0.0';
  const back = tournamentShort
    ? ` The fixture returns to ${tournamentShort} unplayed.`
    : ' The match is removed from My Matches.';
  return `${overs} overs of scoring, both innings, and every ball in the log are discarded.${back} This cannot be undone.`;
}
