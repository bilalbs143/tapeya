import { Link, useNavigate } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { addTileClass } from '@/shared/ui/addTile';
import { Alert } from '@/shared/ui/Alert';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/DropdownMenu';
import { CloseIcon, MoreIcon, PlusIcon, UsersIcon } from '@/shared/ui/icons';
import { StickyActionBar } from '@/shared/ui/StickyActionBar';
import { TabsContent, TabsList, TabsTrigger } from '@/shared/ui/Tabs';

import { groupName, iconPlayerCount, squadState, teamsInGroup, type WorkspaceStageTone } from '../lib/workspaceView';
import type { Tournament } from '../model/schemas';
import { teamCrest, type TournamentTeam } from '../model/teamSchemas';
import { tournamentRoutes } from '../tournamentPaths';
import { ManageTeamDialog } from './ManageTeamDialog';
import type { useTournamentWorkspace } from './useTournamentWorkspace';
import { WorkspaceFixturesPanel } from './WorkspaceFixturesPanel';

type WorkspaceFlow = ReturnType<typeof useTournamentWorkspace>;

export type WorkspaceTab = 'teams' | 'fixtures';

type TournamentWorkspaceBodyProps = {
  flow: WorkspaceFlow;
  tournament: Tournament;
};

type WorkspaceBodyProps = TournamentWorkspaceBodyProps & {
  onTabChange: (tab: WorkspaceTab) => void;
  generating: boolean;
  onGeneratingChange: (open: boolean) => void;
};

type WorkspaceFooterProps = TournamentWorkspaceBodyProps & {
  tab: WorkspaceTab;
  onGenerate: () => void;
};

/** Sticky actions per tab — page owns DockScreen. */
export function TournamentWorkspaceFooter({ flow, tournament, tab, onGenerate }: WorkspaceFooterProps) {
  const { empty, canAdd, hasGroups, neediest, openAttach, teams, fixtureHref, fixtures } = flow;

  if (empty) {
    return (
      <StickyActionBar>
        <Button block onClick={() => openAttach(hasGroups ? 1 : undefined)}>
          Add First Team
        </Button>
      </StickyActionBar>
    );
  }

  if (tab === 'fixtures') {
    // Empty fixtures list carries its own Generate / Add actions.
    if (teams.length < 2 || !fixtures) return null;
    return (
      <StickyActionBar>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onGenerate}>
            Generate
          </Button>
          <Button asChild className="flex-1">
            <Link to={fixtureHref}>Add Fixture</Link>
          </Button>
        </div>
      </StickyActionBar>
    );
  }

  return (
    <StickyActionBar>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          disabled={!canAdd}
          onClick={() => openAttach(neediest != null ? neediest.g : hasGroups ? 1 : undefined)}
        >
          Add Team
        </Button>
        <Button asChild className="flex-1">
          <Link to={tournamentRoutes.squad(tournament.id)}>Squads</Link>
        </Button>
      </div>
    </StickyActionBar>
  );
}

/** Stages, then Teams · Fixtures panes. The page owns the `Tabs` root (tab lives in the URL). */
export function TournamentWorkspaceBody({
  flow,
  tournament,
  onTabChange,
  generating,
  onGeneratingChange,
}: WorkspaceBodyProps) {
  const navigate = useNavigate();
  const {
    teamsQuery,
    teams,
    squadCounts,
    teamCap,
    canAdd,
    atCap,
    empty,
    missing,
    shortSquads,
    xi,
    hasGroups,
    fixtures,
    groupCap,
    neediest,
    stages,
    groups,
    fixtureHref,
    dialog,
    setDialog,
    openAttach,
    handleRemove,
    ungrouped,
    moveTargets,
    handleMove,
  } = flow;

  return (
    <>
      <div className="border-border-subtle flex gap-2 border-b px-4 py-3.5">
        {stages.map((s) => (
          <StageCard
            key={s.key}
            label={s.label}
            value={s.value}
            tone={s.tone}
            onClick={
              s.key === 'squads'
                ? () => navigate(tournamentRoutes.squad(tournament.id))
                : () => onTabChange(s.key === 'teams' ? 'teams' : 'fixtures')
            }
          />
        ))}
      </div>

      {empty ? (
        <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
          <div className="border-border-subtle bg-surface-raised mb-5 grid h-20 w-20 place-items-center rounded-panel border">
            <UsersIcon size="2xl" className="text-brand-text" />
          </div>
          <h2 className="text-title-sm leading-normal font-bold tracking-tight text-ink">
            Add your {teamCap ?? ''} teams
          </h2>
          <p className="text-muted mt-2 max-w-[34ch] text-body-sm leading-relaxed text-pretty">
            Create a new team or pull one you&apos;ve run before — logo, owner and icon players carry over. Squads come
            after; you don&apos;t need a full XI to add a team.
          </p>
        </div>
      ) : (
        <>
          <TabsList variant="underline">
            <TabsTrigger value="teams">Teams</TabsTrigger>
            <TabsTrigger value="fixtures">Fixtures{fixtures ? ` · ${fixtures}` : ''}</TabsTrigger>
          </TabsList>
          <TabsContent value="fixtures" className="mt-0 px-4 pt-3.5 pb-6">
            <WorkspaceFixturesPanel
              tournament={tournament}
              addFixtureHref={fixtureHref}
              canAddFixture={teams.length >= 2}
              generating={generating}
              onGeneratingChange={onGeneratingChange}
            />
          </TabsContent>
          <TabsContent value="teams" className="mt-0 flex flex-col gap-4 px-4 pt-3.5 pb-6">
            {atCap && !fixtures ? (
              <Alert
                tone="info"
                title={
                  <>
                    <span className="type-overline text-brand-text mb-1 block">Next best action</span>
                    Roster is full — schedule match day
                  </>
                }
                description={
                  shortSquads
                    ? `${shortSquads} squad${shortSquads > 1 ? 's are' : ' is'} still short of ${xi} players. You can schedule anyway; Tapeya will ask you to pick the playing side at the toss.`
                    : 'All squads are ready. Add the first fixture to unlock match day.'
                }
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm">
                      <Link to={fixtureHref}>Add Fixture</Link>
                    </Button>
                    <Button asChild size="sm" variant="secondary">
                      <Link to={tournamentRoutes.squad(tournament.id)}>Finish Squads</Link>
                    </Button>
                  </div>
                }
              />
            ) : missing > 0 ? (
              <Alert
                tone="info"
                description={`${missing} team${missing > 1 ? 's' : ''} left${
                  neediest
                    ? ` — ${groupName(neediest.g)} needs ${neediest.left} more before fixtures unlock.`
                    : ` — Add ${missing} more to unlock fixtures.`
                }`}
              />
            ) : fixtures > 0 ? (
              <button
                type="button"
                onClick={() => onTabChange('fixtures')}
                className="border-brand/40 bg-brand/12 hover:bg-brand/18 flex min-h-12 items-center gap-3 rounded-card border px-3.5 text-left"
              >
                <span className="text-brand-text text-body-sm font-bold">Score Match Day</span>
              </button>
            ) : null}

            {atCap ? (
              <p className="text-dim text-2xs leading-relaxed">
                All {teamCap} slots filled — remove a team to add a different one.
              </p>
            ) : null}

            {groups.map((g) => {
              const rows = g === null ? teams : teamsInGroup(teams, g);
              const cap = g === null ? (teamCap ?? rows.length) : groupCap;
              const full = teamCap != null && rows.length >= cap;
              return (
                <section key={String(g)} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="type-overline text-muted">{g === null ? 'Teams' : groupName(g)}</h2>
                    {teamCap != null ? (
                      <span className={cn('font-mono text-3xs font-bold', full ? 'text-positive-2' : 'text-dim')}>
                        {rows.length} / {cap}
                        {full ? ' full' : ''}
                      </span>
                    ) : null}
                  </div>
                  {rows.length ? (
                    <div className="border-border-subtle bg-surface divide-y divide-border overflow-hidden rounded-card border">
                      {rows.map((team) => (
                        <TeamRow
                          key={team.id}
                          team={team}
                          tournamentId={tournament.id}
                          squadSize={squadCounts.get(team.id) ?? 0}
                          xi={xi}
                          grouped={hasGroups}
                          moveTargets={moveTargets(team)}
                          onMove={(target) => void handleMove(team, target)}
                          onRemove={() => void handleRemove(team)}
                        />
                      ))}
                    </div>
                  ) : null}
                  {!full && canAdd ? (
                    <button type="button" onClick={() => openAttach(g ?? undefined)} className={addTileClass}>
                      <PlusIcon size="xs" />
                      {g === null ? 'Add Team' : `Add Team to ${groupName(g)}`}
                    </button>
                  ) : null}
                </section>
              );
            })}

            {ungrouped.length ? (
              <section className="flex flex-col gap-2">
                <h2 className="type-overline text-muted">No Group</h2>
                <Alert
                  tone="warning"
                  description="These teams aren't in a group, so generated fixtures leave them out. Move each one into a group."
                />
                <div className="border-border-subtle bg-surface divide-y divide-border overflow-hidden rounded-card border">
                  {ungrouped.map((team) => (
                    <TeamRow
                      key={team.id}
                      team={team}
                      tournamentId={tournament.id}
                      squadSize={squadCounts.get(team.id) ?? 0}
                      xi={xi}
                      grouped={hasGroups}
                      moveTargets={moveTargets(team)}
                      onMove={(target) => void handleMove(team, target)}
                      onRemove={() => void handleRemove(team)}
                    />
                  ))}
                </div>
              </section>
            ) : null}
          </TabsContent>
        </>
      )}

      {dialog.open ? (
        <ManageTeamDialog
          key={`attach-${dialog.groupIndex ?? 'any'}`}
          open={dialog.open}
          onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
          tournament={tournament}
          attachedTeamIds={teams.map((t) => t.id)}
          attachedCount={teams.length}
          preferredGroupIndex={dialog.groupIndex}
          fullGroups={groups.filter(
            (g): g is number => g !== null && teamCap != null && teamsInGroup(teams, g).length >= groupCap
          )}
          onAttached={() => void teamsQuery.refetch()}
        />
      ) : null}
    </>
  );
}

function StageCard({
  label,
  value,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  tone: WorkspaceStageTone;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={tone === 'locked'}
      className={cn(
        'flex-1 rounded-card border px-2.5 py-2.5 text-left transition-colors hover:border-brand/60 disabled:pointer-events-none',
        tone === 'active' && 'border-brand bg-brand/12',
        tone === 'progress' && 'border-brand/40 bg-brand/12',
        tone === 'done' && 'border-positive/35 bg-positive/10',
        tone === 'locked' && 'border-border-subtle bg-surface-raised opacity-50'
      )}
    >
      <div
        className={cn(
          'type-meta font-bold whitespace-nowrap',
          tone === 'active' || tone === 'progress'
            ? 'text-brand-text'
            : tone === 'done'
              ? 'text-positive-2'
              : 'text-dim'
        )}
      >
        {label}
      </div>
      <div
        className={cn(
          'font-mono mt-1 text-body-sm leading-normal font-bold',
          tone === 'locked' ? 'text-dim' : 'text-ink'
        )}
      >
        {value}
      </div>
    </button>
  );
}

function TeamRow({
  team,
  tournamentId,
  squadSize,
  xi,
  grouped,
  moveTargets,
  onMove,
  onRemove,
}: {
  team: TournamentTeam;
  tournamentId: number;
  squadSize: number;
  xi: number;
  /** Group stage: always the ⋯ menu (Move / Remove), so rows look the same. */
  grouped: boolean;
  /** Groups this team can move into (group stage only; empty hides the menu). */
  moveTargets: number[];
  onMove: (groupIndex: number) => void;
  onRemove: () => void;
}) {
  const s = squadState(squadSize, xi);
  const icons = iconPlayerCount(team.iconPlayers);
  const tone =
    s.tone === 'ready'
      ? 'bg-positive/14 text-positive-2'
      : s.tone === 'short'
        ? 'bg-warning/16 text-warning-soft'
        : 'bg-surface-raised text-dim';

  const metaParts = [
    team.sponsor ? `Sponsor: ${team.sponsor}` : team.city || null,
    `${icons} icon${icons === 1 ? '' : 's'}`,
  ].filter(Boolean);

  return (
    <div className="flex items-center gap-2.5 p-2.5">
      <Avatar crest src={team.logo ?? undefined} name={teamCrest(team)} size="md" className="text-2xs font-bold" />
      <Link to={tournamentRoutes.squad(tournamentId, team.id)} className="min-w-0 flex-1 text-left">
        <p className="truncate text-body-sm font-bold text-ink">{team.name}</p>
        <p className="type-meta text-dim mt-0.5 truncate">{metaParts.join(' · ')}</p>
      </Link>
      <Link
        to={tournamentRoutes.squad(tournamentId, team.id)}
        className={cn(
          'inline-flex h-6 shrink-0 items-center rounded-full px-2 text-2xs font-semibold tabular-nums',
          tone
        )}
      >
        {s.label}
      </Link>
      {grouped || moveTargets.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Team Options for ${team.name}`}
            className="text-dim hover:bg-surface-raised hover:text-ink -mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-icon transition-colors"
          >
            <MoreIcon size="sm" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {moveTargets.map((g) => (
              <DropdownMenuItem key={g} onSelect={() => onMove(g)}>
                Move to {groupName(g)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem destructive onSelect={onRemove}>
              Remove Team
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <button
          type="button"
          aria-label={`Remove ${team.name}`}
          onClick={onRemove}
          className="text-dim hover:text-danger-soft -mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-icon transition-colors"
        >
          <CloseIcon size="xs" />
        </button>
      )}
    </div>
  );
}
