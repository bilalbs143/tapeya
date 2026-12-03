import { plural } from '@/shared/lib/plural';
import { Button } from '@/shared/ui/Button';

import { timeOf } from '../lib/format';
import type { Match } from '../model/schemas';

type TossPendingCardProps = {
  match: Match;
  onSaveToss: () => void;
};

export function TossPendingCard({ match, onSaveToss }: TossPendingCardProps) {
  const home = match.home?.short ?? 'HOME';
  const away = match.away?.short ?? 'AWAY';
  const when = timeOf(match.matchTime) || (match.matchDate ? match.matchDate : null) || 'Toss Not Saved';
  const meta = [when, match.overs != null ? plural(match.overs, 'over') : null, match.tournamentShort ?? 'Quick Match']
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="border-brand/45 bg-surface flex items-center gap-3 rounded-card border px-3.5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-sm font-bold tracking-tight text-ink">
          {home} <span className="text-dim">vs</span> {away}
        </p>
        <p className="type-meta text-dim mt-1 truncate">{meta}</p>
      </div>
      <Button size="sm" className="shrink-0 px-3.5 leading-normal" onClick={onSaveToss}>
        Save Toss
      </Button>
    </div>
  );
}
