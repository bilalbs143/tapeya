<?php

namespace App\Services\SuperOver;

use App\Models\Ball;
use App\Models\Innings;
use App\Models\TournamentMatch;
use App\Services\InningsStatsService;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Who may bat and bowl in a Super Over innings (docs/SUPER_OVER.md §3.3, §4):
 *  - players come from the team's current XI (substitutes in, the players they replaced out);
 *  - from round 2, a batter dismissed in the previous round can't bat, and a bowler
 *    who bowled in it can't bowl;
 *  - the previous over's bowler can't bowl the next over (12-ball Super Overs).
 *
 * The rules are derived from the balls, so they can't drift from what actually happened.
 */
final class SuperOverEligibility
{
    /**
     * Why this delivery's players aren't allowed, or null when they are. Not a Super Over → null.
     *
     * @param  array<string, mixed>  $delivery  normalized ball data with server-side crease and over
     * @param  Collection<int, Ball>  $existingBalls  balls already in this innings
     */
    public function deliveryError(TournamentMatch $match, Innings $innings, array $delivery, Collection $existingBalls): ?string
    {
        if (! $innings->is_super_over) {
            return null;
        }

        $batters = [(int) $delivery['striker_id'], (int) $delivery['non_striker_id']];
        $bowlerId = (int) $delivery['bowler_id'];

        $battingXi = $this->currentXi($match, (int) $innings->batting_team_id);
        if ($battingXi !== [] && array_diff($batters, $battingXi) !== []) {
            return 'Super Over batters must be in the current playing XI.';
        }

        $bowlingXi = $this->currentXi($match, (int) $innings->bowling_team_id);
        if ($bowlingXi !== [] && ! in_array($bowlerId, $bowlingXi, true)) {
            return 'The Super Over bowler must be in the current playing XI.';
        }

        if (array_intersect($batters, $this->bannedBatters($match, $innings)) !== []) {
            return 'A batter dismissed in the previous Super Over can\'t bat in this one.';
        }

        if (in_array($bowlerId, $this->bannedBowlers($match, $innings), true)) {
            return 'A bowler from the previous Super Over can\'t bowl in this one.';
        }

        $over = (int) ($delivery['over'] ?? 0);
        $previousOverBowlers = $existingBalls
            ->filter(fn (Ball $b) => (int) $b->over === $over - 1)
            ->map(fn (Ball $b) => (int) $b->bowler_id);
        if ($over > 0 && $previousOverBowlers->contains($bowlerId)) {
            return 'The same bowler can\'t bowl two overs in a row.';
        }

        return null;
    }

    /**
     * The team's playing XI after substitutions. Empty when no XI was recorded,
     * in which case callers skip the membership check rather than block scoring.
     *
     * @return list<int>
     */
    public function currentXi(TournamentMatch $match, int $teamId): array
    {
        $xi = DB::table('match_players')
            ->where('match_id', $match->id)
            ->where('team_id', $teamId)
            ->pluck('user_id')
            ->map(fn ($id) => (int) $id);

        $subs = DB::table('match_substitutes as s')
            ->join('innings as i', 'i.id', '=', 's.innings_id')
            ->where('s.match_id', $match->id)
            ->where('i.batting_team_id', $teamId)
            ->get(['s.replaced_player_id', 's.substitute_player_id']);

        return $xi
            ->reject(fn (int $id) => $subs->contains('replaced_player_id', $id))
            ->merge($subs->pluck('substitute_player_id')->map(fn ($id) => (int) $id))
            ->unique()
            ->values()
            ->all();
    }

    /** @return list<int> */
    public function bannedBatters(TournamentMatch $match, Innings $innings): array
    {
        $previous = $this->previousRoundInnings($match, $innings, 'batting_team_id');

        return $previous ? InningsStatsService::dismissedPlayerIdsFromBalls($previous->balls) : [];
    }

    /** @return list<int> */
    public function bannedBowlers(TournamentMatch $match, Innings $innings): array
    {
        $previous = $this->previousRoundInnings($match, $innings, 'bowling_team_id');

        return $previous
            ? $previous->balls->map(fn (Ball $b) => (int) $b->bowler_id)->unique()->values()->all()
            : [];
    }

    /** The same side's innings (batting or bowling, per `$side`) in the round before this one. */
    private function previousRoundInnings(TournamentMatch $match, Innings $innings, string $side): ?Innings
    {
        if ($innings->phase() < 2) {
            return null;
        }

        $match->loadMissing('innings.balls');

        return $match->innings->first(fn (Innings $i) => $i->phase() === $innings->phase() - 1
            && (int) $i->{$side} === (int) $innings->{$side});
    }
}
