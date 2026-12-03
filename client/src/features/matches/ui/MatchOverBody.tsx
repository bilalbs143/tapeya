import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { ChevronLeftIcon, ChevronRightIcon, TrophyIcon } from '@/shared/ui/icons';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { EmptyState } from '@/shared/ui/states';

import type { MatchOverInnings } from '../lib/matchOver';
import { splitSuperOverResult, superOverRounds } from '../lib/superOver';
import { SuperOverSummary } from './SuperOverSummary';
import type { useMatchOver } from './useMatchOver';

type MatchOverFlow = ReturnType<typeof useMatchOver>;

type MatchOverBodyProps = {
  flow: MatchOverFlow;
  resultSummary: string | null;
  homeShort: string;
  awayShort: string;
  canOperate: boolean;
  innings?: MatchOverInnings[] | undefined;
  subtitle?: string | null | undefined;
};

function ScoreRow({ inn }: { inn: MatchOverInnings }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="bg-surface-raised font-mono text-ink grid h-7 w-7 shrink-0 place-items-center rounded-nest text-4xs font-bold">
        {inn.short.slice(0, 3)}
      </span>
      <span className="min-w-0 flex-1 truncate text-body-sm leading-normal font-bold text-ink">{inn.short}</span>
      <span className="font-mono text-title-sm font-bold tabular-nums text-ink">
        {inn.runs}-{inn.wickets} <span className="text-muted text-3xs font-semibold">({inn.overs})</span>
      </span>
    </div>
  );
}

/** Complete match hero, MotM card, actions, and picker dialog. */
export function MatchOverBody({
  flow,
  resultSummary,
  homeShort,
  awayShort,
  canOperate,
  innings = [],
  subtitle,
}: MatchOverBodyProps) {
  const {
    picking,
    setPicking,
    motmName,
    selectedId,
    setSelectedId,
    isLoading,
    candidates,
    saveMotm,
    share,
    goList,
    backLabel,
    goCard,
  } = flow;

  const mainInnings = innings.filter((i) => !i.superOverRound);
  const homeInn = mainInnings.find((i) => i.side === 'home');
  const awayInn = mainInnings.find((i) => i.side === 'away');
  const superOvers = superOverRounds(innings);
  const superOverResult = splitSuperOverResult(resultSummary);

  return (
    <div className="bg-surface flex min-h-0 flex-1 flex-col overflow-y-auto">
      <header
        data-surface="navy"
        className="bg-brand-deep border-ink/10 shrink-0 border-b px-3.5 pt-[max(10px,env(safe-area-inset-top))] pb-3.5"
      >
        <div className="flex items-center gap-2">
          <IconButton
            label="Back"
            size="lg"
            variant="ghost"
            onClick={() => goList()}
            className="focus-visible:outline-ink text-body hover:text-ink -m-1.5"
          >
            <ChevronLeftIcon size="xs" />
          </IconButton>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="type-overline bg-surface-raised rounded-chip px-1.5 py-0.5 text-body">Complete</span>
              <h1 className="truncate text-body-sm font-bold text-ink">
                {homeShort} vs {awayShort}
              </h1>
            </div>
            <p className="type-meta text-muted mt-0.5 truncate">{subtitle?.trim() || 'Match Over'}</p>
          </div>
        </div>

        {(homeInn || awayInn) && (
          <div className="mt-3.5 flex flex-col gap-2.5">
            {homeInn ? <ScoreRow inn={homeInn} /> : null}
            {awayInn ? <ScoreRow inn={awayInn} /> : null}
          </div>
        )}

        {superOvers.length ? (
          <SuperOverSummary rounds={superOvers} className="border-ink/10 mt-3 border-t pt-3" />
        ) : null}

        {resultSummary ? (
          <div className="border-positive/50 bg-positive/14 mt-3.5 rounded-field border px-3.5 py-2.5">
            {superOverResult ? (
              <>
                <p className="type-overline text-muted">{superOverResult.eyebrow}</p>
                <p className="mt-0.5 text-body-sm leading-normal font-bold text-ink">{superOverResult.headline}</p>
              </>
            ) : (
              <p className="text-body-sm leading-normal font-bold text-ink">{resultSummary}</p>
            )}
          </div>
        ) : null}
      </header>

      <div className="flex flex-1 flex-col gap-3 px-3.5 pt-3.5 pb-4">
        <div className="border-brand/45 bg-surface flex items-center gap-3 rounded-card border p-3.5">
          <span className="bg-brand/12 text-brand-text grid h-10 w-10 shrink-0 place-items-center rounded-icon">
            <TrophyIcon size="md" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-body-sm font-bold text-ink">Man of the Match</p>
            {motmName ? (
              <p className="text-muted truncate text-2xs">{motmName}</p>
            ) : (
              <p className="text-dim text-2xs">Not set — the only thing left to do</p>
            )}
          </div>
          {canOperate && !motmName ? (
            <Button size="sm" className="shrink-0 px-3.5" onClick={() => setPicking(true)}>
              Pick
            </Button>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Button variant="secondary" className="justify-between" size="lg" block onClick={goCard}>
            Full Scorecard <ChevronRightIcon size="xs" aria-hidden />
          </Button>
          <Button variant="secondary" className="justify-between" size="lg" block onClick={() => void share()}>
            Share the Result <ChevronRightIcon size="xs" aria-hidden />
          </Button>
        </div>

        <div className="mt-auto flex flex-col gap-2.5 pt-4">
          <p className="type-overline text-dim flex items-center justify-center gap-2">
            Scoring closed · Action locked
          </p>
          <Button variant="secondary" size="lg" block onClick={() => goList(true)}>
            {backLabel}
          </Button>
        </div>
      </div>

      <BaseDialog open={picking} onOpenChange={setPicking} showClose>
        <DialogHeader>
          <DialogTitle>Man of the Match</DialogTitle>
          <DialogDescription>Anyone from either playing XI</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {candidates.length === 0 ? (
            <EmptyState
              size="sm"
              framed
              title="No Playing XI Found"
              description="You can set Man of the Match later from the match card."
            />
          ) : (
            <ListGroup className="max-h-[42vh] overflow-y-auto">
              {candidates.map((player) => (
                <ListRow
                  key={player.id}
                  selected={selectedId === player.id}
                  onClick={() => setSelectedId(player.id)}
                  leading={<Avatar name={player.name} size="md" />}
                  title={player.name}
                  subtitle={player.detail || undefined}
                />
              ))}
            </ListGroup>
          )}
          <p className="text-dim mt-3 text-center text-2xs leading-relaxed">
            Skippable — the result stands without it.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" disabled={isLoading} onClick={() => setPicking(false)}>
            Skip for now
          </Button>
          <Button disabled={selectedId == null || isLoading} loading={isLoading} onClick={() => void saveMotm()}>
            Save Man of the Match
          </Button>
        </DialogFooter>
      </BaseDialog>
    </div>
  );
}
