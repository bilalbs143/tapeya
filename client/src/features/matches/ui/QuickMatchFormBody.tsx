import type { ReactNode } from 'react';

import { PageDock } from '@/shared/layout';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { Form } from '@/shared/ui/Form';
import { StickyActionBar } from '@/shared/ui/StickyActionBar';

import { MatchFormatFields } from '../setup/MatchFormatFields';
import { AddQuickMatchPlayerSheet } from './AddQuickMatchPlayerSheet';
import { QuickMatchRoster, QuickMatchVersusCard } from './QuickMatchSetupPanels';
import { SavedTeamPickerDialog } from './SavedTeamPickerDialog';
import type { useQuickMatchForm } from './useQuickMatchForm';

type QuickMatchFormFlow = ReturnType<typeof useQuickMatchForm>;

type QuickMatchFormBodyProps = {
  flow: QuickMatchFormFlow;
  header: ReactNode;
};

/** Setup form, docked save/toss bar, and add-player sheet for QuickMatchPage. */
export function QuickMatchFormBody({ flow, header }: QuickMatchFormBodyProps) {
  const {
    isLoading,
    homeName,
    awayName,
    homeTeamId,
    awayTeamId,
    renameSide,
    pickingTeam,
    setPickingTeam,
    pickSavedTeam,
    homePlayers,
    setHomePlayers,
    awayPlayers,
    setAwayPlayers,
    adding,
    setAdding,
    overs,
    setOvers,
    players,
    setSideSize,
    gate,
    takenIds,
    status,
    addPlayer,
    start,
  } = flow;

  return (
    <>
      <PageDock
        header={header}
        footer={
          <StickyActionBar>
            <p
              className={cn(
                'mb-2.5 flex items-center gap-2 text-2xs leading-snug',
                status.alert ? 'text-danger' : 'text-muted'
              )}
              role={status.alert ? 'alert' : 'status'}
            >
              <span
                className={cn('h-1.5 w-1.5 shrink-0 rounded-full', status.alert ? 'bg-danger' : 'bg-positive')}
                aria-hidden
              />
              {status.text}
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="shrink-0 px-4"
                disabled={!gate.canSave}
                loading={isLoading}
                onClick={() => void start('save')}
              >
                Save Draft
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                disabled={!gate.canToss}
                loading={isLoading}
                onClick={() => void start('toss')}
              >
                Toss & Start Match
              </Button>
            </div>
          </StickyActionBar>
        }
      >
        <Form density="compact" className="flex flex-col px-4 pt-3.5 pb-4" onSubmit={(e) => e.preventDefault()}>
          <MatchFormatFields
            overs={overs}
            players={players}
            onOversChange={setOvers}
            onPlayersChange={setSideSize}
            playersHint="Both rosters resize to match"
          />

          <div className="bg-border-subtle h-px" />

          <QuickMatchVersusCard
            overs={overs}
            players={players}
            homeName={homeName}
            awayName={awayName}
            homeCount={homePlayers.length}
            awayCount={awayPlayers.length}
          />

          <QuickMatchRoster
            letter="A"
            name={homeName}
            onRename={(value) => renameSide('home', value)}
            savedTeam={homeTeamId != null}
            onPickTeam={() => setPickingTeam('home')}
            players={homePlayers}
            target={players}
            onFind={() => setAdding({ side: 'home', mode: 'find' })}
            onWalkUp={() => setAdding({ side: 'home', mode: 'new' })}
            onRemove={(index) => setHomePlayers((list) => list.filter((_, i) => i !== index))}
          />
          <QuickMatchRoster
            letter="B"
            name={awayName}
            onRename={(value) => renameSide('away', value)}
            savedTeam={awayTeamId != null}
            onPickTeam={() => setPickingTeam('away')}
            players={awayPlayers}
            target={players}
            onFind={() => setAdding({ side: 'away', mode: 'find' })}
            onWalkUp={() => setAdding({ side: 'away', mode: 'new' })}
            onRemove={(index) => setAwayPlayers((list) => list.filter((_, i) => i !== index))}
          />
        </Form>
      </PageDock>

      <SavedTeamPickerDialog
        open={pickingTeam != null}
        sideLabel={pickingTeam === 'away' ? 'Side B' : 'Side A'}
        takenTeamId={pickingTeam === 'away' ? homeTeamId : awayTeamId}
        selectedTeamId={pickingTeam === 'away' ? awayTeamId : homeTeamId}
        onOpenChange={(open) => {
          if (!open) setPickingTeam(null);
        }}
        onPick={(team) => {
          if (pickingTeam) void pickSavedTeam(pickingTeam, team);
        }}
      />

      <AddQuickMatchPlayerSheet
        key={adding ? `${adding.side}-${adding.mode}` : 'closed'}
        open={adding != null}
        initialMode={adding?.mode ?? 'find'}
        sideLabel={adding?.side === 'away' ? awayName.trim() || 'Side B' : homeName.trim() || 'Side A'}
        takenIds={takenIds}
        onOpenChange={(open) => {
          if (!open) setAdding(null);
        }}
        onAdd={(player) => {
          if (adding) addPlayer(adding.side, player);
        }}
      />
    </>
  );
}
