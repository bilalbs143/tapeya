import { useState } from 'react';

import { SectionLabel } from '@/shared/layout';
import { cn } from '@/shared/lib/cn';
import { Badge } from '@/shared/ui/Badge';
import { Chip, ChipRow } from '@/shared/ui/Chip';
import { DenseTable, DenseTableFooter, DenseTableHeader, DenseTableRow } from '@/shared/ui/DenseTable';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';

import { defaultInningsIndex, inningsChipLabel } from '../lib/inningsChips';
import { BATTING_COLUMNS, BOWLING_COLUMNS } from '../lib/scorecardColumns';
import type { ScorecardBatter, ScorecardFace } from '../lib/scorecardFace';

function sortedBatters(inn: ScorecardFace): ScorecardBatter[] {
  const list = [...inn.bat];
  if (inn.live) {
    list.sort((a, b) => {
      const ao = !a.out ? 0 : 1;
      const bo = !b.out ? 0 : 1;
      return ao - bo;
    });
  }
  return list;
}

export function InningsScorecardFace({ inn }: { inn: ScorecardFace }) {
  const batters = sortedBatters(inn);

  return (
    <div className="flex flex-col gap-4">
      <div className="border-border-subtle bg-surface flex items-end gap-2.5 rounded-card border px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-display-sm leading-none font-bold text-ink">
            {inn.runs}
            <span className="text-muted text-title-sm leading-none">/{inn.wickets}</span>
          </p>
          <p className="type-overline text-dim mt-1">
            {inn.overs} OV{inn.need ? ` · ${inn.need}` : ''}
          </p>
        </div>
        <div className="flex gap-3.5">
          {inn.crr != null ? (
            <div>
              <p className="type-overline text-dim">CRR</p>
              <p className="font-mono text-body text-body-sm font-bold tabular-nums">{inn.crr}</p>
            </div>
          ) : null}
          <div>
            <p className="type-overline text-dim">Extras</p>
            <p className="font-mono text-body text-body-sm font-bold tabular-nums">{inn.extras}</p>
          </div>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <SectionLabel as="h2">Batting</SectionLabel>
        <DenseTable columns={BATTING_COLUMNS}>
          <DenseTableHeader />
          {batters.length === 0 ? (
            <p className="text-muted px-3 py-4 text-center text-2xs">No batters yet.</p>
          ) : (
            batters.map((b) => {
              const notOut = !b.out;
              return (
                <DenseTableRow
                  key={b.id || b.name}
                  className={cn(notOut && 'bg-positive/8')}
                  cells={{
                    batter: {
                      node: (
                        <span className="block min-w-0">
                          <span className="block truncate text-2xs font-bold text-ink">
                            {b.name}
                            {b.onStrike ? <span className="text-positive-2"> *</span> : null}
                          </span>
                          <span className={cn('block truncate text-4xs', notOut ? 'text-positive-2' : 'text-dim')}>
                            {b.how}
                          </span>
                        </span>
                      ),
                    },
                    runs: b.runs,
                    balls: b.balls,
                    fours: b.fours,
                    sixes: b.sixes,
                    sr: b.sr,
                  }}
                />
              );
            })
          )}
          <DenseTableFooter>
            <span className="type-overline text-muted">Extras{inn.extrasDetail ? ` (${inn.extrasDetail})` : ''}</span>
            <span className="font-mono text-2xs font-bold text-ink tabular-nums">{inn.extras}</span>
          </DenseTableFooter>
        </DenseTable>
      </section>

      <section className="flex flex-col gap-2">
        <SectionLabel as="h2">Bowling</SectionLabel>
        <DenseTable columns={BOWLING_COLUMNS}>
          <DenseTableHeader />
          {inn.bowl.length === 0 ? (
            <p className="text-muted px-3 py-4 text-center text-2xs">No bowling yet.</p>
          ) : (
            inn.bowl.map((b) => (
              <DenseTableRow
                key={b.id || b.name}
                className={cn(b.live && 'bg-brand/10')}
                cells={{
                  bowler: {
                    node: (
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-2xs font-bold text-ink">{b.name}</span>
                        {b.live ? (
                          <span className="font-mono text-brand-text shrink-0 text-4xs font-bold tracking-eyebrow">
                            BOWLING
                          </span>
                        ) : null}
                      </span>
                    ),
                  },
                  overs: b.overs,
                  maidens: b.maidens,
                  runs: b.runs,
                  wickets: b.wickets,
                  econ: b.econ,
                }}
              />
            ))
          )}
        </DenseTable>
      </section>

      {inn.fallOfWickets ? (
        <section className="flex flex-col gap-1">
          <SectionLabel as="h2">Fall of Wickets</SectionLabel>
          <p className="font-mono text-muted text-2xs leading-relaxed font-medium">{inn.fallOfWickets}</p>
        </section>
      ) : null}
    </div>
  );
}

type ScorecardPanelProps = {
  faces: ScorecardFace[];
  loading?: boolean | undefined;
  error?: boolean | undefined;
  onRetry?: (() => void) | undefined;
};

export function ScorecardPanel({ faces, loading, error, onRetry }: ScorecardPanelProps) {
  // null until the scorer picks one: follows the innings being played.
  const [picked, setInnIndex] = useState<number | null>(null);
  const safeIndex = Math.min(picked ?? defaultInningsIndex(faces), Math.max(0, faces.length - 1));

  if (loading) {
    return (
      <div className="flex flex-col gap-3 py-3">
        <Skeleton className="h-8 w-48 rounded-icon" />
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-40 w-full rounded-card" />
      </div>
    );
  }

  if (error) {
    return <ErrorState className="my-8" title="Couldn't Load the Scorecard" onRetry={onRetry} />;
  }

  if (!faces.length) {
    return <EmptyState title="Nothing Scored Yet" description="The scorecard fills in as balls are logged." />;
  }

  const inn = faces[safeIndex] ?? faces[faces.length - 1];
  if (!inn) {
    return <EmptyState title="Nothing Scored Yet" description="The scorecard fills in as balls are logged." />;
  }

  return (
    <div className="flex flex-col gap-4 py-3">
      <ChipRow className="mx-0 px-0">
        {faces.map((face, i) => (
          <Chip
            key={face.id}
            size="sm"
            selected={i === safeIndex}
            onClick={() => setInnIndex(i)}
            aria-label={`${face.sideShort || face.sideName || `Innings ${face.inningsNumber}`}, ${face.label}`}
            leading={
              face.superOverRound ? <span className="bg-warning h-1.5 w-1.5 rounded-full" aria-hidden /> : undefined
            }
          >
            {inningsChipLabel(face)}
          </Chip>
        ))}
      </ChipRow>

      {inn.superOverRound ? (
        <div className="border-warning/40 bg-warning/10 flex items-center gap-2.5 rounded-field border px-3 py-2">
          <Badge variant="warning" className="type-overline bg-warning text-page shrink-0 whitespace-nowrap">
            {inn.label}
          </Badge>
          <p className="type-meta text-muted min-w-0">
            {inn.abandoned ? 'Stopped — the match finished as a tie.' : 'Not in player or team stats.'}
          </p>
        </div>
      ) : null}

      <InningsScorecardFace inn={inn} />
    </div>
  );
}
