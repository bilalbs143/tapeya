import {
  BaseDialog,
  DIALOG_HEADER_ROW,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { PlusIcon } from '@/shared/ui/icons';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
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
      <BaseDialog open={open} onOpenChange={onOpenChange} fullHeight>
        <DialogHeader>
          <DialogTitle>Declare Squad</DialogTitle>
          <DialogDescription>Both sides before the first ball</DialogDescription>

          <div className={cn(DIALOG_HEADER_ROW, 'flex gap-2')}>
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
            className={DIALOG_HEADER_ROW}
            value={query}
            onValueChange={setQuery}
            placeholder="Search or Add a Player"
            label="Search or Add a Player"
          />
        </DialogHeader>

        {!draftReady ? (
          <DialogBody className="gap-2">
            <Skeleton className="h-14 w-full rounded-field" />
            <Skeleton className="h-14 w-full rounded-field" />
          </DialogBody>
        ) : (
          <>
            <DialogBody>
              {query.trim() ? (
                <ListGroup>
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
                </ListGroup>
              ) : null}

              {/* List rhythm matches CreaseSetup (Select Batsman): open rows, no bordered card. The switch is Playing XI vs bench; C / WK sit under the name. */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="type-overline text-muted">Playing XI · {short(side)}</span>
                  <span className="type-meta text-dim">Tap C or WK to assign</span>
                </div>

                {roster.length === 0 ? (
                  <EmptyState
                    size="sm"
                    title="No Players Yet"
                    description={`Search above to add ${short(side)}'s players.`}
                  />
                ) : (
                  <ul className="-mx-2">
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
              </section>

              <p className="text-muted text-2xs leading-relaxed">
                {blocker
                  ? `${short(side)} ${blocker.toLowerCase()}.`
                  : bothValid
                    ? 'Both XIs are set. Save to start scoring.'
                    : `${short(otherSide)} still needs ${otherNeedsLabel}. You can save ${short(side)} now.`}
              </p>
            </DialogBody>

            <DialogFooter>
              <Button variant="secondary" disabled={saving} onClick={() => setSide(otherSide)}>
                {short(otherSide)} Next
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
