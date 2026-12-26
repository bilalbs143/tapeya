import { getApiErrorMessage } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';

import { useEndMatchBreakMutation } from '../api/matchesApi';
import { formatAdminNoteTime } from '../lib/adminActionSheetMeta';
import type { ActiveBreak } from '../model/scoringSession';

type ActiveBreakCardProps = {
  matchId: number;
  activeBreak: ActiveBreak;
  canOperate: boolean;
};

/** The open break, on top of the pad. Scoring the next ball ends it too. */
export function ActiveBreakCard({ matchId, activeBreak, canOperate }: ActiveBreakCardProps) {
  const [endBreak, { isLoading }] = useEndMatchBreakMutation();

  async function end() {
    try {
      await endBreak({ matchId, breakId: activeBreak.id }).unwrap();
      toast({ title: 'Break Ended', tone: 'success' });
    } catch (error) {
      toast({ title: getApiErrorMessage(error, 'Could not end the break.'), tone: 'error' });
    }
  }

  return (
    <section
      aria-label="Break in Progress"
      className="border-border-subtle bg-surface mx-3.5 mt-1 mb-2 flex items-center gap-3 rounded-card border px-3.5 py-3"
    >
      <div className="min-w-0 flex-1">
        <p className="type-overline text-dim">Break in Progress</p>
        <p className="text-ink mt-1 truncate text-sm font-bold">{activeBreak.label}</p>
        {activeBreak.startedAt ? (
          <p className="text-muted mt-0.5 text-2xs">Since {formatAdminNoteTime(activeBreak.startedAt)}</p>
        ) : null}
      </div>
      {canOperate ? (
        <Button size="md" variant="secondary" disabled={isLoading} onClick={() => void end()}>
          {isLoading ? 'Ending…' : 'End Break'}
        </Button>
      ) : null}
    </section>
  );
}
