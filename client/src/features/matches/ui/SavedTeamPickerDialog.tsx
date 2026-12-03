import { useState } from 'react';

import { teamCrest, type TournamentTeam, useGetMyTeamsQuery } from '@/features/tournaments';

import { BaseDialog, DialogBody, DialogDescription, DialogHeader, DialogTitle } from '@/shared/dialogs/BaseDialog';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { Input } from '@/shared/ui/Input';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';

type SavedTeamPickerDialogProps = {
  open: boolean;
  sideLabel: string;
  /** Team already on the other side — can't be picked twice. */
  takenTeamId: number | null;
  selectedTeamId: number | null;
  onOpenChange: (open: boolean) => void;
  onPick: (team: TournamentTeam) => void;
};

/** Quick Match rematch — pick one of my teams (clubs or earlier Quick Match sides). */
export function SavedTeamPickerDialog({
  open,
  sideLabel,
  takenTeamId,
  selectedTeamId,
  onOpenChange,
  onPick,
}: SavedTeamPickerDialogProps) {
  const [search, setSearch] = useState('');
  const term = useDebounce(search, 250);
  const { data: teams = [], isFetching, isError, refetch } = useGetMyTeamsQuery(term, { skip: !open });

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>Saved Teams</DialogTitle>
        <DialogDescription>Pick a team for {sideLabel}. Its players load into the roster.</DialogDescription>
      </DialogHeader>
      <DialogBody>
        <Input
          type="search"
          aria-label="Search My Teams"
          placeholder="Search my teams"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoComplete="off"
        />
        {isError ? (
          <ErrorState title="Couldn’t Load Teams" onRetry={() => void refetch()} />
        ) : isFetching && teams.length === 0 ? (
          <Skeleton className="h-[112px] w-full rounded-card" aria-label="Loading Teams" />
        ) : teams.length === 0 ? (
          <EmptyState
            size="sm"
            title={term.trim() ? 'No Matching Teams' : 'No Saved Teams Yet'}
            description="Sides you name in a Quick Match are saved here after the match is created."
          />
        ) : (
          <ListGroup className="max-h-[50vh] overflow-y-auto">
            {teams.map((team) => (
              <ListRow
                key={team.id}
                disabled={team.id === takenTeamId}
                selected={team.id === selectedTeamId}
                onClick={() => onPick(team)}
                leading={
                  <span className="bg-brand/15 text-brand-text grid h-10 w-10 place-items-center rounded-icon text-2xs font-bold">
                    {teamCrest(team)}
                  </span>
                }
                title={team.name}
                subtitle={team.id === takenTeamId ? 'On the other side' : team.isAdHoc ? 'Quick Match side' : 'Club'}
              />
            ))}
          </ListGroup>
        )}
      </DialogBody>
    </BaseDialog>
  );
}
