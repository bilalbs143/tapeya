import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { getApiErrorMessage } from '@/shared/api/errors';
import { confirm } from '@/shared/dialogs';
import { Button } from '@/shared/ui/Button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/DropdownMenu';
import { MoreIcon } from '@/shared/ui/icons';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';
import { toast } from '@/shared/ui/toast';

import { useGetTournamentMatchesQuery, useRemoveFixtureMutation } from '../api/tournamentsApi';
import { fixtureAction, fixtureEditable, groupFixturesByDay } from '../lib/fixtureActions';
import { groupName } from '../lib/workspaceView';
import type { TournamentFixture } from '../model/matchSchemas';
import type { Tournament } from '../model/schemas';
import { EditFixtureSheet } from './EditFixtureSheet';
import { GenerateFixturesSheet } from './GenerateFixturesSheet';

type WorkspaceFixturesPanelProps = {
  tournament: Tournament;
  /** Where "Add Fixture" goes (Start a Match, prefilled). */
  addFixtureHref: string;
  /** Fixtures need two teams. */
  canAddFixture: boolean;
  /** Generator sheet — opened from the sticky footer or the empty state. */
  generating: boolean;
  onGeneratingChange: (open: boolean) => void;
};

/** Organizer schedule — every fixture with its next move (Start · Resume · View) and pre-toss edits. */
export function WorkspaceFixturesPanel({
  tournament,
  addFixtureHref,
  canAddFixture,
  generating,
  onGeneratingChange,
}: WorkspaceFixturesPanelProps) {
  const tournamentId = tournament.id;
  const hasGroups = (tournament.groupCount ?? 1) > 1;
  /** Tournament venue — hidden on rows that play there, shown when a fixture moves. */
  const defaultVenue = tournament.venueName;
  const { data: fixtures = [], isLoading, isError, refetch } = useGetTournamentMatchesQuery(tournamentId);
  const [removeFixture] = useRemoveFixtureMutation();
  const [editing, setEditing] = useState<TournamentFixture | null>(null);
  const days = useMemo(() => groupFixturesByDay(fixtures), [fixtures]);

  async function handleRemove(fixture: TournamentFixture) {
    const ok = await confirm({
      title: 'Remove Fixture?',
      message: `${fixture.title} will be taken off the schedule. This can't be undone.`,
      confirmLabel: 'Remove Fixture',
      cancelLabel: 'Keep Fixture',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeFixture({ tournamentId, matchId: fixture.id }).unwrap();
      toast({ title: 'Fixture Removed', tone: 'success' });
    } catch (error) {
      toast({ title: "Couldn't Remove Fixture", description: getApiErrorMessage(error, 'Try again.'), tone: 'error' });
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2.5" aria-busy="true" aria-label="Loading Fixtures">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-[120px] w-full rounded-card" />
      </div>
    );
  }

  if (isError) {
    return <ErrorState title="Couldn't Load Fixtures" onRetry={() => void refetch()} />;
  }

  const generator = generating ? (
    <GenerateFixturesSheet tournament={tournament} open onOpenChange={onGeneratingChange} />
  ) : null;

  if (!fixtures.length) {
    return (
      <>
        <EmptyState
          title="No Fixtures Yet"
          description={
            canAddFixture
              ? 'Generate a full round-robin in one go, or add fixtures one at a time.'
              : 'Add at least two teams, then schedule fixtures here.'
          }
          {...(canAddFixture
            ? {
                primaryAction: { label: 'Generate Fixtures', onClick: () => onGeneratingChange(true) },
                secondaryAction: { label: 'Add One Fixture', to: addFixtureHref },
              }
            : {})}
        />
        {generator}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {days.map((day) => (
        <section key={day.key} className="flex flex-col gap-2">
          <h3 className="type-overline text-muted">{day.label}</h3>
          <ListGroup>
            {day.items.map((fx) => (
              <FixtureRow
                key={fx.id}
                fixture={fx}
                hasGroups={hasGroups}
                defaultVenue={defaultVenue}
                onEdit={() => setEditing(fx)}
                onRemove={() => void handleRemove(fx)}
              />
            ))}
          </ListGroup>
        </section>
      ))}

      {generator}

      {editing ? (
        <EditFixtureSheet
          key={editing.id}
          tournamentId={tournamentId}
          fixture={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function FixtureRow({
  fixture,
  hasGroups,
  defaultVenue,
  onEdit,
  onRemove,
}: {
  fixture: TournamentFixture;
  hasGroups: boolean;
  defaultVenue: string | null;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const action = fixtureAction(fixture);
  const editable = fixtureEditable(fixture);
  const time = fixture.matchTime ? fixture.matchTime.slice(0, 5) : null;
  const venue = fixture.venueName?.trim() || null;
  const status =
    action.kind === 'resume'
      ? fixture.apiStatus === 'toss_done'
        ? 'Toss Done'
        : 'Live'
      : fixture.apiStatus === 'cancelled'
        ? 'Cancelled'
        : action.kind === 'view'
          ? 'Result'
          : null;
  const subtitle = [
    status,
    time,
    fixture.overs != null ? `${fixture.overs} Ov` : null,
    hasGroups && fixture.groupIndex != null ? groupName(fixture.groupIndex) : null,
    venue && venue !== defaultVenue?.trim() ? venue : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ListRow
      title={fixture.title}
      subtitle={subtitle || 'Schedule TBA'}
      trailing={
        <span className="flex items-center gap-1">
          <Button asChild size="sm" variant={action.kind === 'view' ? 'ghost' : 'tertiary'}>
            <Link to={action.to}>{action.label}</Link>
          </Button>
          {editable ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`Fixture Options for ${fixture.title}`}
                className="text-muted hover:bg-surface-raised hover:text-ink grid h-9 w-9 place-items-center rounded-icon"
              >
                <MoreIcon size="sm" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={onEdit}>Edit Fixture</DropdownMenuItem>
                <DropdownMenuItem destructive onSelect={onRemove}>
                  Remove Fixture
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </span>
      }
    />
  );
}
