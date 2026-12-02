import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { CloseIcon, PlusIcon } from '@/shared/ui/icons';
import { ListRow } from '@/shared/ui/ListRow';
import { SearchBar } from '@/shared/ui/SearchBar';
import { EmptyState, Skeleton } from '@/shared/ui/states';

import type { DeclareSquadSideKey } from '../lib/declareSquadRoster';
import type { XiPlayer } from '../model/scoringSession';
import { AddQuickMatchPlayerSheet } from './AddQuickMatchPlayerSheet';
import { DeclareSquadPlayerRow } from './DeclareSquadPlayerRow';
import { DeclareSquadSideChip } from './DeclareSquadSideChip';
import { useDeclareSquadScreen } from './useDeclareSquadScreen';

type DeclareSquadScreenProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  matchId: number;
  tournamentId: number | null;
  playersPerSide: number;
  home: { id: number; short: string };
  away: { id: number; short: string };
  battingSide: DeclareSquadSideKey;
  homeXi: XiPlayer[];
  awayXi: XiPlayer[];
};

/** Squad → XI → C/WK. Local draft owns the sheet after seed; do not let refetch clobber mid-edit. */
export function DeclareSquadScreen(props: DeclareSquadScreenProps) {
  const { open, onOpenChange, playersPerSide } = props;
  const {
    isQuick,
    side,
    setSide,
    query,
    setQuery,
    saving,
    walkUpOpen,
    setWalkUpOpen,
    draftReady,
    squads,
    roster,
    candidates,
    exactMatch,
    assignedIds,
    blocker,
    bothValid,
    otherSide,
    otherNeedsLabel,
    short,
    roleLabel,
    addFromPool,
    setPlaying,
    setCaptain,
    setKeeper,
    save,
    addWalkUp,
  } = useDeclareSquadScreen(props);

  return (
    <>
      {/* handle + close in the header — not the peek-height BaseDialog default. */}
      <BaseDialog
        open={open}
        onOpenChange={onOpenChange}
        showClose={false}
        showHandle={false}
        // Phone: clear of status chrome; `tab:top-0` restores BaseDialog’s inset-0 centre.
        shellClassName="top-[max(48px,env(safe-area-inset-top))] tab:top-0"
        contentClassName="flex h-auto max-h-none flex-1 flex-col overflow-hidden p-0"
      >
        <DialogHeader className="border-border-subtle shrink-0 border-b pr-5 pb-3">
          <span aria-hidden className="bg-surface-raised mx-auto mb-2 block h-1 w-9.5 rounded-full tab:hidden" />

          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <DialogTitle>Declare Squad</DialogTitle>
              <DialogDescription>Both sides before the first ball</DialogDescription>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
              className="bg-surface text-body focus-visible:outline-brand grid h-8.5 w-8.5 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <CloseIcon size="xs" />
            </button>
          </div>

          <div className="mt-2 flex gap-2">
            <DeclareSquadSideChip
              short={short('home')}
              roleLabel={roleLabel('home')}
              roster={squads.home}
              playersPerSide={playersPerSide}
              active={side === 'home'}
              onClick={() => setSide('home')}
            />
            <DeclareSquadSideChip
              short={short('away')}
              roleLabel={roleLabel('away')}
              roster={squads.away}
              playersPerSide={playersPerSide}
              active={side === 'away'}
              onClick={() => setSide('away')}
            />
          </div>

          <SearchBar
            className="mt-2"
            value={query}
            onValueChange={setQuery}
            placeholder="Search or Add a Player"
            label="Search or Add a Player"
          />
        </DialogHeader>

        {!draftReady ? (
          <DialogBody className="flex flex-col gap-2">
            <Skeleton className="h-14 w-full rounded-field" />
            <Skeleton className="h-14 w-full rounded-field" />
          </DialogBody>
        ) : (
          <>
            <DialogBody className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden px-0 pb-0">
              {query.trim() ? (
                <div className="border-border-subtle divide-border-subtle bg-surface mx-5 mt-3 shrink-0 divide-y overflow-hidden rounded-card border">
                  {candidates.map((p) => (
                    <ListRow
                      key={p.id}
                      onClick={() => addFromPool(p)}
                      leading={<Avatar name={p.name} size="sm" />}
                      title={p.name}
                      subtitle={[p.role, p.hand].filter(Boolean).join(' · ') || undefined}
                      trailing={<span className="text-brand-text px-2 text-body-sm font-semibold">Add</span>}
                    />
                  ))}
                  {isQuick && !exactMatch ? (
                    <ListRow
                      onClick={() => setWalkUpOpen(true)}
                      leading={
                        <span className="bg-brand/12 text-brand-text grid h-8 w-8 place-items-center rounded-full">
                          <PlusIcon size="xs" />
                        </span>
                      }
                      title={query.trim() ? `Add “${query.trim()}”` : 'Add a walk-up'}
                      subtitle="New player for this match"
                    />
                  ) : null}
                  {!candidates.length && !isQuick ? (
                    <EmptyState
                      size="sm"
                      title="No Matching Players"
                      description="Nobody on this team’s squad matches that name."
                    />
                  ) : null}
                </div>
              ) : null}

              {/* List rhythm matches CreaseSetup (Select Batsman): open rows, no bordered card. The switch is Playing XI vs bench; C / WK sit under the name. */}
              <div className="flex min-h-0 flex-1 flex-col pt-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-3 px-5">
                  <span className="type-overline text-dim">Playing XI · {short(side)}</span>
                  <span className="type-meta text-dim">Tap C or WK to assign</span>
                </div>

                {roster.length === 0 ? (
                  <EmptyState
                    size="sm"
                    title="No Players Yet"
                    description={`Search above to add ${short(side)}'s players.`}
                  />
                ) : (
                  <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
                    {roster.map((p) => (
                      <li key={p.id}>
                        <DeclareSquadPlayerRow
                          p={p}
                          onPlaying={setPlaying}
                          onCaptain={setCaptain}
                          onKeeper={setKeeper}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <p className="text-muted shrink-0 px-5 pt-2 pb-1 text-2xs leading-relaxed">
                {blocker
                  ? `${short(side)} ${blocker.toLowerCase()}.`
                  : bothValid
                    ? 'Both XIs are set — save to open the pad.'
                    : `${short(otherSide)} still needs ${otherNeedsLabel}. You can save ${short(side)} now — the sheet reopens on Add Bowler.`}
              </p>
            </DialogBody>

            <DialogFooter>
              <Button variant="secondary" disabled={saving} onClick={() => setSide(otherSide)}>
                {short(otherSide)} next
              </Button>
              <Button disabled={Boolean(blocker) || saving} loading={saving} onClick={() => void save()}>
                Save Playing XI
              </Button>
            </DialogFooter>
          </>
        )}
      </BaseDialog>

      {isQuick ? (
        <AddQuickMatchPlayerSheet
          open={walkUpOpen}
          sideLabel={short(side)}
          takenIds={[...assignedIds]}
          initialMode={query.trim().length >= 2 ? 'find' : 'new'}
          onOpenChange={setWalkUpOpen}
          onAdd={(player) => {
            void addWalkUp(player);
          }}
        />
      ) : null}
    </>
  );
}
