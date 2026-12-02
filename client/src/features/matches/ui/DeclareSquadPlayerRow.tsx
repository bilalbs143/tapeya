import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { Switch } from '@/shared/ui/Switch';

import type { DeclareSquadPlayer } from '../model/squadSchemas';

type DeclareSquadPlayerRowProps = {
  p: DeclareSquadPlayer;
  onPlaying: (id: number, playing: boolean) => void;
  onCaptain: (id: number) => void;
  onKeeper: (id: number) => void;
};

/**
 * One squad row — same rhythm as the crease picker list: avatar, name on its own line,
 * C / WK + role on the second line, Playing XI switch on the right.
 */
export function DeclareSquadPlayerRow({ p, onPlaying, onCaptain, onKeeper }: DeclareSquadPlayerRowProps) {
  const roleLine = p.playing
    ? [p.role, shortHand(p.hand)].filter(Boolean).join(' · ') || 'Player'
    : 'Benched · available as sub';

  return (
    <div className="flex min-h-15 items-center gap-3 rounded-field px-2 py-2">
      <Avatar name={p.name} size="sm" className={cn(!p.playing && 'opacity-60')} />

      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-body-sm font-bold', p.playing ? 'text-ink' : 'text-muted')}>{p.name}</p>
        <div className="mt-1 flex min-w-0 items-center gap-1.5">
          {p.playing ? (
            <>
              <RoleChip
                label="C"
                roleDescription="captain"
                name={p.name}
                active={p.captain}
                tone="brand"
                onClick={() => onCaptain(p.id)}
              />
              <RoleChip
                label="WK"
                roleDescription="wicket keeper"
                name={p.name}
                active={p.keeper}
                tone="positive"
                onClick={() => onKeeper(p.id)}
              />
            </>
          ) : null}
          <span className="type-meta text-dim min-w-0 truncate">{roleLine}</span>
        </div>
      </div>

      {/* after: pseudo widens the 34×20 switch to a 44px hit area. */}
      <div className="-mr-1 grid h-11 w-12 shrink-0 place-items-center">
        <Switch
          checked={p.playing}
          onCheckedChange={(next) => onPlaying(p.id, next)}
          aria-label={`Playing XI, ${p.name}`}
          className="after:absolute after:-inset-3 after:content-['']"
        />
      </div>
    </div>
  );
}

/** "Right Handed Batter" → "RHB" so the role line fits beside the C / WK chips. */
function shortHand(hand: string | null | undefined) {
  if (!hand) return null;
  if (/^right/i.test(hand)) return 'RHB';
  if (/^left/i.test(hand)) return 'LHB';
  return hand;
}

function RoleChip({
  label,
  roleDescription,
  name,
  active,
  tone,
  onClick,
}: {
  label: string;
  roleDescription: string;
  name: string;
  active: boolean;
  tone: 'brand' | 'positive';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`${label}, ${roleDescription}, ${name}`}
      className={cn(
        "font-mono focus-visible:outline-brand relative inline-flex h-6 min-w-7 shrink-0 items-center justify-center rounded-chip px-1.5 text-3xs font-bold transition-colors focus-visible:outline-2 after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-['']",
        active
          ? tone === 'positive'
            ? 'bg-positive text-white'
            : 'bg-brand text-white'
          : 'border-border text-dim hover:text-ink border border-dashed'
      )}
    >
      {label}
    </button>
  );
}
