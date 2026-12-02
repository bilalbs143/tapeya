import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { CheckIcon, ChevronRightIcon } from '@/shared/ui/icons';

import type { AdminPlayer } from '../lib/adminActionSheetTypes';

type AdminActionPlayerPickRowProps = {
  player: AdminPlayer;
  selected: boolean;
  meta?: string | undefined;
  metaTone?: 'positive' | undefined;
  disabled?: boolean | undefined;
  chevron?: boolean | undefined;
  bordered?: boolean | undefined;
  onClick: () => void;
};

export function AdminActionPlayerPickRow({
  player,
  selected,
  meta,
  metaTone,
  disabled,
  chevron,
  bordered,
  onClick,
}: AdminActionPlayerPickRowProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'focus-visible:outline-brand flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:opacity-40',
        bordered && 'border-border-subtle rounded-icon border',
        selected && bordered ? 'border-brand bg-brand/12' : bordered ? 'bg-surface' : null,
        selected && !bordered ? 'bg-brand/12' : !bordered ? 'bg-surface' : null
      )}
    >
      <Avatar name={player.name} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-bold text-ink">{player.name}</span>
        {meta ? (
          <span
            className={cn(
              'type-meta mt-0.5 block truncate tabular-nums',
              metaTone === 'positive' ? 'text-positive font-semibold' : 'text-dim'
            )}
          >
            {meta}
          </span>
        ) : null}
      </span>
      {selected && !chevron ? <CheckIcon size="xs" className="text-brand-text shrink-0" /> : null}
      {chevron ? <ChevronRightIcon size="xs" className="text-dim shrink-0" aria-hidden /> : null}
    </button>
  );
}
