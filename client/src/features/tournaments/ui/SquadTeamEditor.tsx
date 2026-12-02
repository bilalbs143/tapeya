import { DockScreen } from '@/shared/layout';
import { cn } from '@/shared/lib/cn';
import { Alert } from '@/shared/ui/Alert';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { Chip, ChipRow } from '@/shared/ui/Chip';
import { CloseIcon } from '@/shared/ui/icons';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { SearchBar } from '@/shared/ui/SearchBar';
import { EmptyState, Skeleton } from '@/shared/ui/states';

import type { SquadEditorSaveState } from '../lib/squadEditor';
import type { Tournament } from '../model/schemas';
import { playerDisplayName, shortTeamLabel, SQUAD_XI } from '../model/squadSchemas';
import { teamCrest, type TournamentTeam } from '../model/teamSchemas';
import { useSquadTeamEditor } from './useSquadTeamEditor';

type SquadTeamEditorProps = {
  tournamentId: number;
  tournament: Tournament;
  teams: TournamentTeam[];
  selectedTeam: TournamentTeam;
  onSelectTeam: (id: number) => void;
  onBack: () => void;
};

/** Team chips + search + autosave body for SquadEditorPage. */
export function SquadTeamEditor({
  tournamentId,
  tournament,
  teams,
  selectedTeam,
  onSelectTeam,
  onBack,
}: SquadTeamEditorProps) {
  const {
    squad,
    query,
    setQuery,
    saveState,
    saveError,
    occupiedByPlayerId,
    searching,
    lookupFetching,
    searchResults,
    addPlayer,
    removePlayer,
    retrySave,
    short,
    fillPct,
    groupLabel,
    subtitle,
    squadCap,
    showSquadSkeleton,
  } = useSquadTeamEditor({ tournamentId, tournament, teams, selectedTeam });

  return (
    <DockScreen title="Squads" subtitle={subtitle} onBack={onBack} action={<SavePill state={saveState} />}>
      <div className="flex flex-col gap-4 px-4 pt-3.5 pb-6">
        <ChipRow>
          {teams.map((tm) => {
            const on = tm.id === selectedTeam.id;
            const count = on ? squad.length : null;
            return (
              <Chip
                key={tm.id}
                size="sm"
                selected={on}
                onClick={() => onSelectTeam(tm.id)}
                trailing={
                  count != null ? (
                    <span
                      className={cn(
                        'font-mono tabular-nums',
                        count >= SQUAD_XI ? 'text-positive-2' : count ? 'text-muted' : 'text-dim'
                      )}
                    >
                      {count}
                    </span>
                  ) : null
                }
              >
                {shortTeamLabel(tm.name)}
              </Chip>
            );
          })}
        </ChipRow>

        <div data-surface="navy" className="border-border bg-surface-navy rounded-card border px-3.5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Avatar
              crest
              name={teamCrest(selectedTeam)}
              size="lg"
              className="bg-surface-raised text-body-sm font-bold"
            />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-body-sm font-bold tracking-tight text-ink">{selectedTeam.name}</h2>
              <p className="type-overline text-dim mt-0.5">{groupLabel ?? 'Squad'}</p>
            </div>
            <div className="text-right">
              <p className="font-mono text-title-sm leading-none font-bold text-muted">
                {squad.length}
                <span className="text-dim text-2xs font-bold"> / {SQUAD_XI}</span>
              </p>
              <p className="type-overline text-dim mt-0.5">Min XI</p>
            </div>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-black/35">
            <div
              className={cn('h-full rounded-full', short ? 'bg-brand' : 'bg-positive')}
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>

        <section className="flex flex-col gap-2">
          <SearchBar value={query} onValueChange={setQuery} label="Search Players" placeholder="Search Players…" />

          {searching ? (
            lookupFetching ? (
              <Skeleton className="h-16 w-full rounded-card" />
            ) : searchResults.length ? (
              <>
                <p className="type-overline text-dim">
                  {searchResults.length} player{searchResults.length === 1 ? '' : 's'} found
                </p>
                <ListGroup>
                  {searchResults.map((p) => {
                    const clash = occupiedByPlayerId.get(p.id);
                    const label = playerDisplayName(p);
                    return (
                      <ListRow
                        key={p.id}
                        leading={<Avatar name={label} size="sm" />}
                        title={label}
                        subtitle={
                          clash ? (
                            <span className="text-danger-soft">Already in {clash.teamName}</span>
                          ) : (
                            p.playingRole?.trim() || p.nickname || 'Player'
                          )
                        }
                        trailing={
                          <Button
                            variant="tertiary"
                            size="sm"
                            disabled={Boolean(clash) || squad.length >= squadCap}
                            onClick={() => addPlayer(p)}
                          >
                            {clash ? 'Taken' : 'Add'}
                          </Button>
                        }
                      />
                    );
                  })}
                </ListGroup>
              </>
            ) : (
              <EmptyState
                size="sm"
                framed
                title="No Player by That Name"
                description="Players must have a Tapeya account to join a squad. They'll appear here once they sign up."
              />
            )
          ) : null}
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="type-overline text-muted">Squad · {squad.length}</h2>
            {squad.length > 0 && saveState === 'saved' ? (
              <span className="type-overline text-dim">Saves as You Go</span>
            ) : null}
          </div>

          {showSquadSkeleton ? (
            <Skeleton className="h-32 w-full rounded-card" />
          ) : squad.length ? (
            <ul className="border-border-subtle bg-surface divide-border-subtle divide-y overflow-hidden rounded-card border">
              {squad.map((p, i) => (
                <li key={p.id} className="flex min-h-14 items-center gap-2.5 py-2 pr-1.5 pl-3.5">
                  <span className="text-dim font-mono w-6 shrink-0 text-2xs font-bold tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-sm font-bold text-ink">{p.name}</span>
                    <span className="type-meta text-dim mt-0.5 block">{p.role?.trim() || 'Player'}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => removePlayer(p.id)}
                    className="text-dim hover:text-danger-soft grid h-10 w-10 shrink-0 place-items-center rounded-icon transition-colors"
                  >
                    <CloseIcon size="xs" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              size="sm"
              framed
              title="Squad Is Empty"
              description="That's allowed — schedule matches now and declare the XI at the toss. The workspace flags this team as No Squad until then."
            />
          )}
        </section>
      </div>

      {saveState === 'error' ? (
        <Alert
          tone="danger"
          className="sticky bottom-0 z-20 mx-4 mb-4"
          title="Couldn't save — player put back"
          description={saveError ?? 'Network dropped mid-save. Nothing was half-written.'}
          action={
            <Button size="sm" variant="secondary" onClick={retrySave}>
              Retry
            </Button>
          }
        />
      ) : null}
    </DockScreen>
  );
}

function SavePill({ state }: { state: SquadEditorSaveState }) {
  if (state === 'saving') {
    return <span className="type-overline text-dim shrink-0 rounded-chip bg-surface-raised px-2.5 py-1">Saving…</span>;
  }
  if (state === 'error') {
    return (
      <span className="type-overline bg-danger/14 text-danger-soft shrink-0 rounded-chip px-2.5 py-1">Not saved</span>
    );
  }
  return (
    <span className="bg-positive/14 text-positive-2 font-mono inline-flex shrink-0 items-center gap-1 rounded-chip px-2.5 py-1 text-4xs leading-normal font-bold uppercase">
      Saved
    </span>
  );
}
