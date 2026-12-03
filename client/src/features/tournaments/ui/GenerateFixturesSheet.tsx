import { useState } from 'react';

import { getApiErrorMessage } from '@/shared/api/errors';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { addTileClass } from '@/shared/ui/addTile';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { DatePicker } from '@/shared/ui/DatePicker';
import { Field } from '@/shared/ui/Field';
import { IconButton } from '@/shared/ui/IconButton';
import { CloseIcon, PlusIcon } from '@/shared/ui/icons';
import { Input } from '@/shared/ui/Input';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { EmptyState } from '@/shared/ui/states';
import { toast } from '@/shared/ui/toast';

import { useGenerateFixturesMutation } from '../api/tournamentsApi';
import { groupFixturesByDay } from '../lib/fixtureActions';
import { groupName } from '../lib/workspaceView';
import { generatorStartDate, type PlannedFixture } from '../model/generatorSchemas';
import type { Tournament } from '../model/schemas';

type GenerateFixturesSheetProps = {
  tournament: Tournament;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const MAX_SLOTS = 4;
const SLOT_DEFAULTS = ['10:00', '14:00', '17:30', '20:00'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Round-robin generator: pick the first day and the daily time slots → preview → create.
 * Pairings that already have a fixture are skipped server-side, so re-running fills gaps.
 */
export function GenerateFixturesSheet({ tournament, open, onOpenChange }: GenerateFixturesSheetProps) {
  const [startDate, setStartDate] = useState(() => generatorStartDate(tournament.startDate, todayIso()));
  const [times, setTimes] = useState<string[]>(['10:00', '14:00']);
  const [preview, setPreview] = useState<PlannedFixture[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [generate, { isLoading }] = useGenerateFixturesMutation();
  const hasGroups = (tournament.groupCount ?? 1) > 1;

  const validTimes = times.filter((t) => /^\d{2}:\d{2}$/.test(t));
  const uniqueTimes = [...new Set(validTimes)].sort();
  const ready = Boolean(startDate) && uniqueTimes.length > 0;

  function changeSetup(next: () => void) {
    next();
    setPreview(null);
  }

  async function run(dryRun: boolean) {
    if (!ready) return;
    try {
      const result = await generate({ tournamentId: tournament.id, startDate, times: uniqueTimes, dryRun }).unwrap();
      if (dryRun) {
        setPreview(result.fixtures);
        setSkipped(result.skippedTeams);
        return;
      }
      toast({
        title: result.created ? `${result.created} Fixtures Added` : 'Nothing to Add',
        tone: 'success',
      });
      onOpenChange(false);
    } catch (error) {
      toast({
        title: "Couldn't Generate Fixtures",
        description: getApiErrorMessage(error, 'Try again.'),
        tone: 'error',
      });
    }
  }

  const days = preview ? groupFixturesByDay(preview) : [];

  return (
    <BaseDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0"
    >
      <DialogHeader>
        <DialogTitle>Generate Fixtures</DialogTitle>
        <DialogDescription>
          {hasGroups ? 'Every team plays each team in its group once.' : 'Every team plays every other team once.'}
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="min-h-0 flex-1 overflow-y-auto">
        <DatePicker
          label="First Match Day"
          required
          days="any"
          value={startDate}
          onChange={(v) => changeSetup(() => setStartDate(v))}
        />
        <Field label="Match Times Each Day" required hint="Fixtures fill these slots in order, then the next day.">
          {() => (
            <div className="flex flex-col gap-2">
              {times.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    type="time"
                    aria-label={`Slot ${i + 1}`}
                    value={t}
                    className="flex-1"
                    onChange={(e) =>
                      changeSetup(() => setTimes((list) => list.map((x, j) => (j === i ? e.target.value : x))))
                    }
                  />
                  {times.length > 1 ? (
                    <IconButton
                      label={`Remove Slot ${i + 1}`}
                      onClick={() => changeSetup(() => setTimes((list) => list.filter((_, j) => j !== i)))}
                    >
                      <CloseIcon size="xs" />
                    </IconButton>
                  ) : null}
                </div>
              ))}
              {times.length < MAX_SLOTS ? (
                <button
                  type="button"
                  className={addTileClass}
                  onClick={() =>
                    changeSetup(() =>
                      setTimes((list) => [...list, SLOT_DEFAULTS.find((d) => !list.includes(d)) ?? '18:00'])
                    )
                  }
                >
                  <PlusIcon size="xs" />
                  Add Time Slot
                </button>
              ) : null}
            </div>
          )}
        </Field>

        {preview && skipped.length > 0 ? (
          <Alert
            tone="warning"
            title={`${skipped.length} Team${skipped.length === 1 ? '' : 's'} Left Out`}
            description={`${skipped.join(', ')} ${skipped.length === 1 ? 'has' : 'have'} no group yet, so ${skipped.length === 1 ? "it isn't" : "they aren't"} in this plan. Set a group on the Teams tab, then generate again.`}
          />
        ) : null}

        {preview ? (
          preview.length === 0 ? (
            <EmptyState
              size="sm"
              title="Nothing to Add"
              description="Every pairing already has a fixture. Add teams, or add a one-off fixture instead."
            />
          ) : (
            <div className="flex flex-col gap-3">
              <Alert
                tone="info"
                description={`${preview.length} fixtures over ${days.length} day${days.length === 1 ? '' : 's'}. Venue, overs and players come from the tournament — edit any fixture later.`}
              />
              {days.map((day) => (
                <section key={day.key} className="flex flex-col gap-2">
                  <h3 className="type-overline text-muted">{day.label}</h3>
                  <ListGroup>
                    {day.items.map((fx) => (
                      <ListRow
                        key={fx.key}
                        title={fx.title}
                        subtitle={[fx.matchTime, hasGroups && fx.groupIndex != null ? groupName(fx.groupIndex) : null]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                    ))}
                  </ListGroup>
                </section>
              ))}
            </div>
          )
        ) : null}
      </DialogBody>
      <DialogFooter>
        {preview && preview.length > 0 ? (
          <>
            <Button variant="secondary" onClick={() => setPreview(null)}>
              Change
            </Button>
            <Button loading={isLoading} onClick={() => void run(false)}>
              Add {preview.length} Fixtures
            </Button>
          </>
        ) : (
          <Button loading={isLoading} disabled={!ready} onClick={() => void run(true)}>
            Preview Fixtures
          </Button>
        )}
      </DialogFooter>
    </BaseDialog>
  );
}
