import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { BoltIcon, TrophyIcon } from '@/shared/ui/icons';

type CreateMatchTilesProps = {
  startMatchTo: string;
  quickMatchTo: string;
  className?: string | undefined;
};

export function CreateMatchTiles({ startMatchTo, quickMatchTo, className }: CreateMatchTilesProps) {
  return (
    <div className={cn('grid grid-cols-2 gap-2.5', className)}>
      <Link
        to={startMatchTo}
        className="bg-brand focus-visible:outline-brand flex min-h-24 flex-col justify-between rounded-card p-3.5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[.98] transition-transform duration-120"
      >
        <span className="text-white" aria-hidden>
          <TrophyIcon size="md" />
        </span>
        <span>
          <span className="type-card-title block">Start a Match</span>
          <span className="type-meta mt-0.5 block text-white/80">Tournament fixture</span>
        </span>
      </Link>

      <Link
        to={quickMatchTo}
        className="border-border-subtle bg-surface text-ink focus-visible:outline-brand flex min-h-24 flex-col justify-between rounded-card border p-3.5 text-left focus-visible:outline-2 active:scale-[.98] transition-transform duration-120"
      >
        <span className="text-positive" aria-hidden>
          <BoltIcon size="md" />
        </span>
        <span>
          <span className="type-card-title block">Quick Match</span>
          <span className="type-meta text-muted mt-0.5 block">Two sides, no tournament</span>
        </span>
      </Link>
    </div>
  );
}
