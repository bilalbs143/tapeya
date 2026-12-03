import { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { DockScreen } from '@/shared/layout';
import { IconButton } from '@/shared/ui/IconButton';
import { EyeIcon, PencilIcon } from '@/shared/ui/icons';
import { ErrorState, Skeleton } from '@/shared/ui/states';
import { Tabs } from '@/shared/ui/Tabs';

import { parseTournamentIdParam, tournamentDetailShouldRedirectPublic } from '../lib/tournamentDetail';
import { tournamentMetaLine } from '../model/schemas';
import { tournamentRoutes } from '../tournamentPaths';
import { EditTournamentSheet } from '../ui/EditTournamentSheet';
import { TournamentWorkspaceBody, TournamentWorkspaceFooter, type WorkspaceTab } from '../ui/TournamentWorkspaceBody';
import { useTournamentWorkspace } from '../ui/useTournamentWorkspace';

function tabFromSearch(raw: string | null, hasFixtures: boolean): WorkspaceTab {
  if (raw === 'teams' || raw === 'fixtures') return raw;
  return hasFixtures ? 'fixtures' : 'teams';
}

/** `/tournaments/:id/manage` — organizer workspace (Teams · Fixtures). Non-managers go to the public hub. */
export default function TournamentManagePage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tournamentId = parseTournamentIdParam(id);
  const validId = tournamentId != null;

  const flow = useTournamentWorkspace(tournamentId ?? 0, validId);
  const { tournamentQuery, teamsQuery, tournament, empty, teams } = flow;
  const [editing, setEditing] = useState(false);
  const [generating, setGenerating] = useState(false);

  const listBack = () => navigate(tournamentRoutes.list());
  const ready =
    validId && !tournamentQuery.isLoading && !teamsQuery.isLoading && !tournamentQuery.isError && tournament != null;

  if (ready && tournamentDetailShouldRedirectPublic(tournament.canManage)) {
    return <Navigate to={tournamentRoutes.public(tournament.id)} replace />;
  }

  const tab = tabFromSearch(searchParams.get('tab'), (tournament?.matchesCount ?? 0) > 0);
  const setTab = (next: WorkspaceTab) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('tab', next);
        return params;
      },
      { replace: true }
    );

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as WorkspaceTab)} className="flex min-h-0 flex-1 flex-col">
      <DockScreen
        title={ready ? tournament.name : 'Workspace'}
        subtitle={ready ? tournamentMetaLine(tournament) : 'Teams, Squads and Fixtures'}
        onBack={listBack}
        action={
          ready ? (
            <span className="flex items-center gap-1.5">
              <IconButton
                label="Public Page"
                variant="outline"
                size="sm"
                className="h-8 w-8 rounded-icon"
                onClick={() => navigate(tournamentRoutes.public(tournament.id))}
              >
                <EyeIcon size="2xs" className="text-muted" />
              </IconButton>
              <IconButton
                label="Edit Tournament"
                variant="outline"
                size="sm"
                className="h-8 w-8 rounded-icon"
                onClick={() => setEditing(true)}
              >
                <PencilIcon size="2xs" className="text-muted" />
              </IconButton>
            </span>
          ) : undefined
        }
        footer={
          ready ? (
            <TournamentWorkspaceFooter
              flow={flow}
              tournament={tournament}
              tab={empty ? 'teams' : tab}
              onGenerate={() => setGenerating(true)}
            />
          ) : undefined
        }
      >
        {!validId ? (
          <ErrorState page title="Tournament Not Found" description="That link doesn’t look right." />
        ) : tournamentQuery.isLoading || teamsQuery.isLoading ? (
          <div className="flex flex-col gap-3 px-4 py-6" aria-busy="true" aria-label="Loading Workspace">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-16 w-full rounded-card" />
            <Skeleton className="h-20 w-full rounded-card" />
          </div>
        ) : tournamentQuery.isError || !tournament ? (
          <ErrorState
            page
            title="Couldn't Load Workspace"
            description="Check your connection and try again."
            onRetry={() => {
              void tournamentQuery.refetch();
              void teamsQuery.refetch();
            }}
          />
        ) : (
          <TournamentWorkspaceBody
            flow={flow}
            tournament={tournament}
            onTabChange={setTab}
            generating={generating}
            onGeneratingChange={setGenerating}
          />
        )}
        {ready && editing ? (
          <EditTournamentSheet
            tournament={tournament}
            teamsCount={teams.length}
            open
            onOpenChange={(open) => {
              if (!open) setEditing(false);
            }}
          />
        ) : null}
      </DockScreen>
    </Tabs>
  );
}
