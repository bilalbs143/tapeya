import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/plural';
import { Button } from '@/shared/ui/Button';

import { useGetMatchLiveSnapshotQuery } from '../api/matchesApi';
import { inningsLabel } from '../lib/superOver';
import type { MatchLiveSnapshot } from '../model/liveSchemas';
import type { Match } from '../model/schemas';

type ScorerLiveCardProps = {
  match: Match;
  onResume: () => void;
};

/** Scorer live card — short codes, overs pill, chase line; totals from match-state. */

export function ScorerLiveCard({ match, onResume }: ScorerLiveCardProps) {
  const { data: live } = useGetMatchLiveSnapshotQuery(
    {
      matchId: match.id,
      homeId: match.home?.id ?? null,
      awayId: match.away?.id ?? null,
    },
    { pollingInterval: 15_000 }
  );

  const place = [match.tournamentShort, match.venueName].filter(Boolean).join(' · ');
  const pill = livePill(match, live);
  const batting = live?.batting === 'away' ? match.away : match.home;
  const fielding = live?.batting === 'away' ? match.home : match.away;
  const battingScore = live?.batting === 'away' ? live.awayScore : (live?.homeScore ?? null);
  const fieldingScore = live?.batting === 'away' ? live.homeScore : (live?.awayScore ?? null);
  const chase = chaseLine(match, live);

  return (
    <div className="border-positive/45 bg-surface rounded-card border p-3.5">
      <div className="mb-2.5 flex items-center gap-2.5">
        <span className="type-overline bg-positive/14 text-positive rounded-chip px-1.5 py-0.5">{pill}</span>
        {place ? <span className="type-meta text-dim truncate">{place}</span> : null}
      </div>

      <div className={cn(chase ? 'mb-1' : 'mb-3')}>
        <p className="text-body-lg leading-normal font-bold text-ink">
          {batting?.short ?? 'HOME'} <span className="font-mono">{battingScore || '—'}</span>
        </p>
        <p className="text-muted mt-0.5 text-2xs leading-normal font-semibold">
          {fielding?.short ?? 'AWAY'}{' '}
          {fieldingScore ? (
            <span className="font-mono">{fieldingScore}</span>
          ) : (
            <span className="type-overline text-dim">yet to bat</span>
          )}
        </p>
      </div>

      {chase ? <p className="text-positive mb-3 text-2xs leading-normal font-semibold">{chase}</p> : null}

      <Button variant="positive" block onClick={onResume}>
        Resume Scoring
      </Button>
    </div>
  );
}

function livePill(match: Match, live: MatchLiveSnapshot | null | undefined): string {
  if (!live) {
    const overs = match.overs != null ? plural(match.overs, 'over') : null;
    return ['In Progress', overs].filter(Boolean).join(' · ');
  }
  if (live.tiePending) return 'Scores Level';
  if (live.inningsBreak) return 'Innings Break';
  const phase = inningsLabel(live.inningsNumber, live.superOverRound);
  return live.oversDisplay ? `${phase} · ${live.oversDisplay}` : phase;
}

function chaseLine(match: Match, live: MatchLiveSnapshot | null | undefined): string | null {
  if (!live?.chase || live.inningsBreak) return null;
  const chasing = live.batting === 'away' ? match.away : match.home;
  const { need, ballsLeft } = live.chase;
  if (need <= 0) return null;
  if (ballsLeft != null)
    return `${chasing?.short ?? 'Side'} need ${plural(need, 'run')} from ${plural(ballsLeft, 'ball')}`;
  return `${chasing?.short ?? 'Side'} need ${plural(need, 'run')}`;
}
