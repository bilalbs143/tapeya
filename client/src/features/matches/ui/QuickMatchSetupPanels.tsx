import { useState } from 'react';

import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { CloseIcon, PencilIcon, PlusIcon, ProgressRingIcon, SearchIcon, UsersIcon } from '@/shared/ui/icons';
import { Input } from '@/shared/ui/Input';
import { EmptyState } from '@/shared/ui/states';

import { quickMatchInitials } from '../lib/quickMatchForm';
import type { QuickMatchPlayer } from '../lib/quickMatchPayload';

export function QuickMatchVersusCard({
  overs,
  players,
  homeName,
  awayName,
  homeCount,
  awayCount,
}: {
  overs: number;
  players: number;
  homeName: string;
  awayName: string;
  homeCount: number;
  awayCount: number;
}) {
  return (
    <section className="border-border-subtle bg-surface overflow-hidden rounded-card border">
      <div className="relative flex">
        <span className="bg-border absolute top-4 bottom-4 left-1/2 w-px -translate-x-1/2" aria-hidden />
        <SideCrest name={homeName} fallback="A" count={homeCount} target={players} />
        <SideCrest name={awayName} fallback="B" count={awayCount} target={players} />
        <span className="border-surface bg-brand font-mono absolute top-1/2 left-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 text-4xs font-bold tracking-eyebrow text-white">
          VS
        </span>
      </div>
      <p className="type-overline border-border-subtle bg-surface-raised text-muted border-t px-3 py-2.5 text-center">
        {overs} overs · {players} a side
      </p>
    </section>
  );
}

function SideCrest({
  name,
  fallback,
  count,
  target,
}: {
  name: string;
  fallback: string;
  count: number;
  target: number;
}) {
  const ready = name.trim().length > 0 && count >= target && target > 0;
  const missing = Math.max(0, target - count);
  const ratio = target > 0 ? Math.min(1, count / target) : 0;

  return (
    <div className="flex flex-1 flex-col items-center gap-2 px-2 py-4 text-center">
      <RosterRing ratio={ratio} ready={ready} label={quickMatchInitials(name, fallback)} />
      <p className="max-w-full truncate text-body-sm font-bold tracking-tight text-ink uppercase">
        {name.trim() || `Side ${fallback}`}
      </p>
      <span
        className={cn(
          'type-overline inline-flex rounded-full px-2 py-1',
          ready ? 'bg-positive/16 text-positive' : 'bg-surface-raised text-muted'
        )}
      >
        {ready ? `Ready · ${count}` : `${missing} more needed`}
      </span>
    </div>
  );
}

function RosterRing({ ratio, ready, label }: { ratio: number; ready: boolean; label: string }) {
  return (
    <span className="relative grid size-14 place-items-center">
      <ProgressRingIcon
        progress={ratio}
        className="absolute inset-0"
        progressClassName={ready || ratio >= 1 ? 'stroke-positive' : 'stroke-brand'}
      />
      <span className="bg-surface-raised font-mono grid size-9 place-items-center rounded-full text-4xs font-bold text-ink">
        {label}
      </span>
    </span>
  );
}

export function QuickMatchRoster({
  letter,
  name,
  onRename,
  savedTeam,
  onPickTeam,
  players,
  target,
  onFind,
  onWalkUp,
  onRemove,
}: {
  letter: string;
  name: string;
  onRename: (value: string) => void;
  /** Side is a saved team (rematch) rather than a new name. */
  savedTeam: boolean;
  onPickTeam: () => void;
  players: QuickMatchPlayer[];
  target: number;
  onFind: () => void;
  onWalkUp: () => void;
  onRemove: (index: number) => void;
}) {
  const [editing, setEditing] = useState(name.trim().length === 0);
  const full = players.length >= target;
  const ready = name.trim().length > 0 && players.length === target;
  const ratio = target > 0 ? Math.min(100, Math.round((players.length / target) * 100)) : 0;

  return (
    <section className="border-border-subtle bg-surface overflow-hidden rounded-card border">
      <div className="flex items-center gap-2 px-3.5 pt-3.5 pb-2">
        {editing ? (
          <div className="min-w-0 flex-1">
            <Input
              value={name}
              aria-label={`Side ${letter} name`}
              placeholder={`Side ${letter} name`}
              onChange={(event) => onRename(event.target.value)}
              onBlur={() => {
                if (name.trim()) setEditing(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && name.trim()) setEditing(false);
              }}
            />
          </div>
        ) : (
          <span className="border-border-subtle flex h-11 min-w-0 flex-1 items-center truncate rounded-field border px-3 text-body-sm font-bold text-ink">
            {name.trim()}
          </span>
        )}
        <button
          type="button"
          aria-label={`Rename side ${letter}`}
          onClick={() => setEditing(true)}
          className="bg-surface-raised text-brand-text grid h-11 w-11 shrink-0 place-items-center rounded-field"
        >
          <PencilIcon size="2xs" />
        </button>
      </div>
      <div className="flex items-center justify-between gap-2 px-3.5 pb-2">
        <span className="text-muted min-w-0 truncate text-2xs">{savedTeam ? 'Saved team' : null}</span>
        <Button size="sm" variant="tertiary" className="shrink-0" onClick={onPickTeam}>
          <UsersIcon size="2xs" />
          {savedTeam ? 'Change Team' : 'Use Saved Team'}
        </Button>
      </div>

      <div className="px-3.5 pb-3">
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="type-overline text-muted">Roster</span>
          <span className={cn('font-mono text-2xs font-bold', ready ? 'text-positive' : 'text-muted')}>
            {players.length} / {target}
            {ready ? ' · ready' : ''}
          </span>
        </div>
        <div
          className="bg-surface-raised h-1.5 overflow-hidden rounded-full"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={players.length}
          aria-label={`${name.trim() || `Side ${letter}`} roster`}
        >
          <div
            className={cn('h-full rounded-full', ready ? 'bg-positive' : 'bg-brand')}
            style={{ width: `${ratio}%` }}
          />
        </div>
      </div>

      {players.length > 0 ? (
        <ul className="flex flex-col gap-2 px-3.5 pb-1">
          {players.map((player, index) => (
            <li
              key={`${player.userId ?? player.phone ?? player.name}-${index}`}
              className="bg-surface-raised flex min-h-11 items-center gap-2.5 rounded-field px-3"
            >
              <span className="font-mono text-muted w-5 text-2xs font-bold">{index + 1}</span>
              <span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink">{player.name}</span>
              <button
                type="button"
                onClick={() => onRemove(index)}
                className="text-muted grid size-8 place-items-center rounded-icon"
                aria-label={`Remove ${player.name}`}
              >
                <CloseIcon size="sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          size="sm"
          framed
          className="mx-3.5"
          title="No Players Yet"
          description="Find players on Tapeya or add a walk-up."
        />
      )}

      <div className="flex gap-2 p-3.5">
        <Button variant="secondary" className="flex-1" disabled={full} onClick={onFind}>
          <SearchIcon size="sm" />
          Find on Tapeya
        </Button>
        <Button variant="secondary" className="flex-1" disabled={full} onClick={onWalkUp}>
          <PlusIcon size="sm" />
          Walk-up
        </Button>
      </div>
    </section>
  );
}
