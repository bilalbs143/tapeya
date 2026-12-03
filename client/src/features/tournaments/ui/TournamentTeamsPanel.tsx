import { useMemo } from 'react';

import { useGetSquadPoolQuery } from '@/features/matches';

import { Avatar } from '@/shared/ui/Avatar';
import { Chip, ChipRow } from '@/shared/ui/Chip';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';

import { useGetTournamentTeamsQuery } from '../api/tournamentsApi';
import { groupName } from '../lib/workspaceView';
import { teamCrest, type TournamentTeam } from '../model/teamSchemas';

type TournamentTeamsPanelProps = {
  tournamentId: number;
  onOpenSquad: (teamId: number) => void;
};

export function TournamentTeamsPanel({ tournamentId, onOpenSquad }: TournamentTeamsPanelProps) {
  const { data: teams = [], isLoading, isError, refetch } = useGetTournamentTeamsQuery(tournamentId);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-panel" />
        ))}
      </div>
    );
  }

  if (isError) {
    return <ErrorState title="Could Not Load Teams" onRetry={() => void refetch()} />;
  }

  if (!teams.length) {
    return (
      <EmptyState title="No Teams Yet" description="Teams appear here when the organizer publishes the squad list." />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {teams.map((team) => (
        <button
          key={team.id}
          type="button"
          onClick={() => onOpenSquad(team.id)}
          className="border-border-subtle bg-surface flex w-full items-center gap-2.5 rounded-panel border px-3 py-2.5 text-left"
        >
          <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-panel bg-[linear-gradient(150deg,var(--color-positive),var(--color-brand-deep))] text-4xs font-bold text-white">
            {teamCrest(team)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-bold text-ink">{team.name}</span>
            <span className="type-meta text-dim block">
              {team.groupIndex != null ? groupName(team.groupIndex) : 'Team'}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

type TournamentSquadsPanelProps = {
  tournamentId: number;
  teamParam: string | null;
  onSelect: (teamId: number) => void;
};

/** Squad drill-in — team chips + player rows. */

export function TournamentSquadsPanel({ tournamentId, teamParam, onSelect }: TournamentSquadsPanelProps) {
  const { data: teams = [], isLoading, isError, refetch } = useGetTournamentTeamsQuery(tournamentId);

  const selected: TournamentTeam | null = useMemo(() => {
    if (!teams.length) return null;
    const fromParam = teamParam != null ? teams.find((t) => String(t.id) === teamParam) : null;
    return fromParam ?? teams[0] ?? null;
  }, [teams, teamParam]);

  const {
    data: squad = [],
    isLoading: squadLoading,
    isError: squadError,
    refetch: refetchSquad,
  } = useGetSquadPoolQuery(
    { teamId: selected?.id ?? 0, tournamentId },
    {
      skip: selected == null,
    }
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-12 w-full rounded-panel" />
      </div>
    );
  }

  if (isError) {
    return <ErrorState title="Could Not Load Squads" onRetry={() => void refetch()} />;
  }

  if (!teams.length) {
    return <EmptyState title="No Squads Yet" description="Squads appear once teams are listed for this tournament." />;
  }

  return (
    <div className="flex flex-col gap-3">
      <ChipRow>
        {teams.map((team) => (
          <Chip key={team.id} size="sm" selected={selected?.id === team.id} onClick={() => onSelect(team.id)}>
            {team.code?.trim() || team.name}
          </Chip>
        ))}
      </ChipRow>

      {squadLoading ? (
        <Skeleton className="h-42 w-full rounded-card" />
      ) : squadError ? (
        <ErrorState title="Could Not Load Squad" onRetry={() => void refetchSquad()} />
      ) : squad.length ? (
        <ul className="border-border-subtle divide-border-subtle bg-surface divide-y overflow-hidden rounded-card border">
          {squad.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 px-3.5 py-2">
              <Avatar name={p.name} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body-sm font-bold text-ink">{p.name}</span>
                {p.role ? <span className="type-meta text-dim block truncate">{p.role}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Squad Not Listed" description="This side hasn't published a squad for the tournament yet." />
      )}
    </div>
  );
}
