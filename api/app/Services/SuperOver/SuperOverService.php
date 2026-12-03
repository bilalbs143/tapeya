<?php

namespace App\Services\SuperOver;

use App\Enums\Event\InningsEndReasonEnum;
use App\Enums\Event\InningsStatusEnum;
use App\Enums\Event\MatchResultTypeEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Exceptions\Scoring\ScoringConflictException;
use App\Models\Innings;
use App\Models\TournamentMatch;
use App\Services\MatchCompletionService;
use App\Support\Scoring\InningsLimits;
use App\Support\Scoring\TieRules;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Super Over rounds on a level match (docs/SUPER_OVER.md §3, §7.1–7.2).
 *
 * A round is a pair of innings (3–4, 5–6, …) with their own ball and wicket limits.
 * Results are decided by {@see MatchCompletionService}; this service only
 * opens, abandons and removes rounds, and says which innings are locked.
 *
 * Writes lock the match row, so two scorers pressing the same button get one round,
 * and the loser of the race sees a conflict.
 */
final class SuperOverService
{
    public const MIN_BALLS = 1;

    public const MAX_BALLS = 12;

    public const DEFAULT_WICKETS = 2;

    /**
     * Opens the next round. Idempotent: retrying a round that was just created
     * (same setup, no balls yet) returns that round instead of a second pair.
     *
     * @return Collection<int, Innings> the pair, batting-first innings first
     */
    public function start(TournamentMatch $match, int $balls, ?int $wickets, int $battingFirstTeamId): Collection
    {
        return DB::transaction(function () use ($match, $balls, $wickets, $battingFirstTeamId) {
            $match = $this->lockMatch($match);

            $fieldingFirstTeamId = $this->opponentOf($match, $battingFirstTeamId);
            $maxWickets = $this->wicketsFor($match, $wickets);
            $latest = $this->latestRound($match);

            if (! $match->tie_pending) {
                if ($latest !== null && $this->isRetryOf($latest, $balls, $maxWickets, $battingFirstTeamId)) {
                    return $latest;
                }

                throw new ScoringConflictException($match->status === MatchStatusEnum::COMPLETED
                    ? 'Match is already completed.'
                    : 'There is no tie to resolve.');
            }

            $round = $latest === null ? 1 : $latest->first()->phase() + 1;
            $sides = [[$battingFirstTeamId, $fieldingFirstTeamId], [$fieldingFirstTeamId, $battingFirstTeamId]];

            $pair = collect($sides)->map(fn (array $side, int $i) => Innings::create([
                'match_id' => $match->id,
                'innings_number' => 2 * $round + 1 + $i,
                'is_super_over' => true,
                'super_over_round' => $round,
                'max_balls' => $balls,
                'max_wickets' => $maxWickets,
                'batting_team_id' => $side[0],
                'bowling_team_id' => $side[1],
                'status' => InningsStatusEnum::NOT_STARTED,
            ]));

            // Main-innings crease hints must not carry into the Super Over.
            $match->update(['tie_pending' => false, 'super_over_balls' => $balls, 'pending_crease' => null]);

            return $pair;
        });
    }

    /**
     * Completes the match as a tie: from the tie sheet, or mid-Super Over, where the
     * open innings are marked abandoned and stay on the scorecard.
     */
    public function finishTie(TournamentMatch $match): TournamentMatch
    {
        return DB::transaction(function () use ($match) {
            $match = $this->lockMatch($match);

            if ($match->status === MatchStatusEnum::COMPLETED) {
                throw new ScoringConflictException('Match is already completed.');
            }

            $open = $match->innings->filter(
                fn (Innings $i) => $i->is_super_over && $i->status !== InningsStatusEnum::COMPLETED,
            );
            if (! $match->tie_pending && $open->isEmpty()) {
                throw new ScoringConflictException('There is no tie to finish.');
            }

            if (! TieRules::for($match)->canFinishAsTie(TieRules::roundsPlayed($match->innings))) {
                throw ValidationException::withMessages([
                    'match' => ['This fixture must play a Super Over.'],
                ]);
            }

            foreach ($open as $innings) {
                $innings->update([
                    'status' => InningsStatusEnum::COMPLETED,
                    'end_reason' => InningsEndReasonEnum::SUPER_OVER_ABANDONED,
                ]);
            }

            $match->update([
                'status' => MatchStatusEnum::COMPLETED,
                'tie_pending' => false,
                'winning_team_id' => null,
                'win_by_runs' => null,
                'win_by_wickets' => null,
                'result_type' => MatchResultTypeEnum::TIE,
                'pending_crease' => null,
            ]);

            return $match->fresh();
        });
    }

    /** Undoes a setup made by mistake: drops the latest round while neither innings has a ball. */
    public function removeLatestRound(TournamentMatch $match): TournamentMatch
    {
        return DB::transaction(function () use ($match) {
            $match = $this->lockMatch($match);

            if ($match->status === MatchStatusEnum::COMPLETED) {
                throw new ScoringConflictException('Match is already completed.');
            }

            $latest = $this->latestRound($match);
            if ($latest === null) {
                throw new ScoringConflictException('There is no Super Over to remove.');
            }

            if ($latest->contains(fn (Innings $i) => $i->balls()->exists())) {
                throw new ScoringConflictException('This Super Over has started. Undo its balls first.');
            }

            Innings::query()->whereKey($latest->modelKeys())->delete();
            $match->update(['tie_pending' => true, 'pending_crease' => null]);

            return $match->fresh();
        });
    }

    /**
     * Why balls in this innings can't change, or null when they can. Main innings lock once
     * a round is created (one rule, §7.1), each round once the next one is, and the whole
     * match once a tie is finished mid-Super Over.
     */
    public function lockReason(TournamentMatch $match, Innings $innings): ?string
    {
        $match->loadMissing('innings');

        if ($match->innings->contains(fn (Innings $i) => $i->end_reason === InningsEndReasonEnum::SUPER_OVER_ABANDONED)) {
            return 'The match was finished as a tie.';
        }

        $latestPhase = (int) $match->innings->max(fn (Innings $i) => $i->phase());
        if ($innings->phase() < $latestPhase) {
            return 'Remove the Super Over first.';
        }

        return null;
    }

    /**
     * @return Collection<int, Innings>|null
     */
    private function latestRound(TournamentMatch $match): ?Collection
    {
        $superOvers = $match->innings->filter(fn (Innings $i) => $i->is_super_over);
        if ($superOvers->isEmpty()) {
            return null;
        }

        $round = $superOvers->max(fn (Innings $i) => $i->phase());

        return $superOvers->filter(fn (Innings $i) => $i->phase() === $round)->sortBy('innings_number')->values();
    }

    /** @param  Collection<int, Innings>  $round */
    private function isRetryOf(Collection $round, int $balls, int $wickets, int $battingFirstTeamId): bool
    {
        $first = $round->first();

        return (int) $first->batting_team_id === $battingFirstTeamId
            && (int) $first->max_balls === $balls
            && (int) $first->max_wickets === $wickets
            && ! $round->contains(fn (Innings $i) => $i->balls()->exists());
    }

    /** Default 2 (three batters), never more than the side can lose. */
    private function wicketsFor(TournamentMatch $match, ?int $wickets): int
    {
        $cap = InningsLimits::for($match)->maxWickets;
        $wanted = $wickets ?? min(self::DEFAULT_WICKETS, $cap);

        if ($wanted < 1 || $wanted > $cap) {
            throw ValidationException::withMessages([
                'wickets' => ["Wickets must be between 1 and {$cap}."],
            ]);
        }

        return $wanted;
    }

    private function opponentOf(TournamentMatch $match, int $teamId): int
    {
        return match ($teamId) {
            (int) $match->home_team_id => (int) $match->away_team_id,
            (int) $match->away_team_id => (int) $match->home_team_id,
            default => throw ValidationException::withMessages([
                'batting_first_team_id' => ['Pick one of the two teams in this match.'],
            ]),
        };
    }

    private function lockMatch(TournamentMatch $match): TournamentMatch
    {
        $locked = TournamentMatch::query()->lockForUpdate()->findOrFail($match->id);
        $locked->load(['tournament', 'innings' => fn ($q) => $q->orderBy('innings_number')]);

        return $locked;
    }
}
