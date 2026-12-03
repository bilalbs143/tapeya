import { type FormEvent, useState } from 'react';

import { MatchFormatFields } from '@/features/matches';

import { getApiErrorMessage } from '@/shared/api/errors';
import {
  BaseDialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Button } from '@/shared/ui/Button';
import { DatePicker } from '@/shared/ui/DatePicker';
import { Field } from '@/shared/ui/Field';
import { Form, FormRow } from '@/shared/ui/Form';
import { Input } from '@/shared/ui/Input';
import { NumberStepper } from '@/shared/ui/NumberStepper';
import { toast } from '@/shared/ui/toast';

import { useUpdateTournamentMutation } from '../api/tournamentsApi';
import { tournamentEditDiff, type TournamentEditDraft } from '../lib/tournamentEdit';
import type { Tournament } from '../model/schemas';

type EditTournamentSheetProps = {
  tournament: Tournament;
  teamsCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function draftFrom(t: Tournament): TournamentEditDraft {
  return {
    name: t.name,
    shortName: t.shortName ?? '',
    venueName: t.venueName ?? '',
    startDate: t.startDate ?? '',
    endDate: t.endDate ?? '',
    prize: t.prize ?? '',
    numberOfTeams: t.teamCap ?? 2,
    groupCount: t.groupCount ?? 1,
    defaultOvers: t.defaultOvers ?? 20,
    defaultPlayersPerSide: t.defaultPlayersPerSide ?? 11,
  };
}

/** Organizer edit — details, dates, cap, groups (until fixtures exist) and default match format. */
export function EditTournamentSheet({ tournament, teamsCount, open, onOpenChange }: EditTournamentSheetProps) {
  const [initial] = useState(() => draftFrom(tournament));
  const [d, setD] = useState(initial);
  const [updateTournament, { isLoading }] = useUpdateTournamentMutation();

  const hasGroups = (tournament.groupCount ?? 1) > 1;
  const groupsLocked = tournament.matchesCount > 0;
  const dateError = d.startDate && d.endDate && d.endDate < d.startDate ? "End date can't be before the start." : null;
  const ready =
    Boolean(d.name.trim() && d.shortName.trim() && d.venueName.trim() && d.startDate && d.endDate) && !dateError;
  const diff = tournamentEditDiff(initial, d);
  const dirty = Object.keys(diff).length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !dirty) return;
    try {
      await updateTournament({ tournamentId: tournament.id, input: diff }).unwrap();
      toast({ title: 'Tournament Updated', tone: 'success' });
      onOpenChange(false);
    } catch (error) {
      toast({ title: "Couldn't Save Changes", description: getApiErrorMessage(error, 'Try again.'), tone: 'error' });
    }
  }

  return (
    <BaseDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0"
    >
      <DialogHeader>
        <DialogTitle>Edit Tournament</DialogTitle>
        <DialogDescription>{tournament.name}</DialogDescription>
      </DialogHeader>
      <Form onSubmit={(e) => void submit(e)} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="min-h-0 flex-1 overflow-y-auto">
          <Input
            label="Name"
            required
            value={d.name}
            maxLength={60}
            onChange={(e) => setD((s) => ({ ...s, name: e.target.value }))}
          />
          <Input
            label="Short Name"
            required
            value={d.shortName}
            maxLength={64}
            onChange={(e) => setD((s) => ({ ...s, shortName: e.target.value }))}
          />
          <Input
            label="Venue"
            required
            value={d.venueName}
            maxLength={255}
            onChange={(e) => setD((s) => ({ ...s, venueName: e.target.value }))}
          />
          <FormRow>
            <DatePicker
              label="Starts"
              required
              days="any"
              value={d.startDate}
              onChange={(startDate) => setD((s) => ({ ...s, startDate }))}
            />
            <DatePicker
              label="Ends"
              required
              days="any"
              value={d.endDate}
              error={dateError ?? undefined}
              onChange={(endDate) => setD((s) => ({ ...s, endDate }))}
            />
          </FormRow>
          <Input
            label="Prize"
            value={d.prize}
            placeholder="e.g. Trophy + cash"
            onChange={(e) => setD((s) => ({ ...s, prize: e.target.value }))}
          />

          <h3 className="type-section text-ink pt-2">Structure</h3>
          <Field
            label="Number of Teams"
            required
            hint={teamsCount ? `${teamsCount} already in — can't go lower.` : undefined}
          >
            <NumberStepper
              value={d.numberOfTeams}
              min={Math.max(2, teamsCount)}
              max={500}
              onChange={(numberOfTeams) => setD((s) => ({ ...s, numberOfTeams }))}
              decreaseLabel="Decrease Teams"
              increaseLabel="Increase Teams"
            />
          </Field>
          {hasGroups ? (
            <Field label="Number of Groups" required hint={groupsLocked ? 'Locked once fixtures exist.' : undefined}>
              <NumberStepper
                value={d.groupCount}
                min={2}
                max={16}
                disabled={groupsLocked}
                onChange={(groupCount) => setD((s) => ({ ...s, groupCount }))}
                decreaseLabel="Decrease Groups"
                increaseLabel="Increase Groups"
              />
            </Field>
          ) : null}

          <h3 className="type-section text-ink pt-2">Match Format</h3>
          <MatchFormatFields
            overs={d.defaultOvers}
            players={d.defaultPlayersPerSide}
            onOversChange={(defaultOvers) => setD((s) => ({ ...s, defaultOvers }))}
            onPlayersChange={(defaultPlayersPerSide) => setD((s) => ({ ...s, defaultPlayersPerSide }))}
            oversHint="New fixtures start with this; each can still change it."
          />
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button type="submit" loading={isLoading} disabled={!ready || !dirty}>
            Save Changes
          </Button>
        </DialogFooter>
      </Form>
    </BaseDialog>
  );
}
