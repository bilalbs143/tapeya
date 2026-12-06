import { type FormEvent, useState } from 'react';

import { MatchFormatFields } from '@/features/matches';

import { getApiErrorMessage } from '@/shared/api/errors';
import {
  BaseDialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogForm,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Button } from '@/shared/ui/Button';
import { DatePicker } from '@/shared/ui/DatePicker';
import { Field } from '@/shared/ui/Field';
import { Input } from '@/shared/ui/Input';
import { SwitchRow } from '@/shared/ui/Switch';
import { toast } from '@/shared/ui/toast';

import { type FixtureUpdateBody, useUpdateFixtureMutation } from '../api/tournamentsApi';
import type { TournamentFixture } from '../model/matchSchemas';

type EditFixtureSheetProps = {
  tournamentId: number;
  fixture: TournamentFixture;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Reschedule a fixture before its toss — date, time, venue, format. */
export function EditFixtureSheet({ tournamentId, fixture, open, onOpenChange }: EditFixtureSheetProps) {
  const [date, setDate] = useState(fixture.matchDate ?? '');
  const [time, setTime] = useState((fixture.matchTime ?? '').slice(0, 5));
  const [venue, setVenue] = useState(fixture.venueName ?? '');
  const [overs, setOvers] = useState(fixture.overs ?? 20);
  const [players, setPlayers] = useState(fixture.playersPerSide ?? 11);
  const [knockout, setKnockout] = useState(fixture.isKnockout);
  const [updateFixture, { isLoading }] = useUpdateFixtureMutation();

  const ready = Boolean(date && /^\d{2}:\d{2}$/.test(time) && venue.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const body: FixtureUpdateBody = {
      match_date: date,
      match_time: time,
      venue_name: venue.trim(),
      overs,
      players_per_side: players,
      is_knockout: knockout,
    };
    try {
      await updateFixture({ tournamentId, matchId: fixture.id, body }).unwrap();
      toast({ title: 'Fixture Updated', tone: 'success' });
      onOpenChange(false);
    } catch (error) {
      toast({ title: "Couldn't Update Fixture", description: getApiErrorMessage(error, 'Try again.'), tone: 'error' });
    }
  }

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>Edit Fixture</DialogTitle>
        <DialogDescription>{fixture.title}</DialogDescription>
      </DialogHeader>
      <DialogForm onSubmit={(e) => void submit(e)}>
        <DialogBody>
          <Field label="Date & Time" required>
            <div className="grid grid-cols-2 gap-2.5">
              <DatePicker days="any" value={date} onChange={setDate} placeholder="Date" />
              <Input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </Field>
          <Input label="Venue" required value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={255} />
          <MatchFormatFields overs={overs} players={players} onOversChange={setOvers} onPlayersChange={setPlayers} />
          <SwitchRow
            boxed
            label="Knockout / Playoff"
            description="A tie must be settled by a Super Over."
            checked={knockout}
            onCheckedChange={setKnockout}
          />
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button type="submit" loading={isLoading} disabled={!ready}>
            Save Changes
          </Button>
        </DialogFooter>
      </DialogForm>
    </BaseDialog>
  );
}
