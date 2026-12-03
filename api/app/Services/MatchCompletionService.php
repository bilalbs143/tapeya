<?php

namespace App\Services;

use App\Enums\Event\InningsEndReasonEnum;
use App\Enums\Event\InningsStatusEnum;
use App\Enums\Event\MatchResultTypeEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Models\Ball;
use App\Models\Innings;
use App\Models\TournamentMatch;
use App\Support\Scoring\ChaseOutcome;
use App\Support\Scoring\InningsLimits;
use Illuminate\Support\Collection;

/**
 * Marks innings and the match as completed from ball data, sets match winner for standings.
 * Re-evaluates on every change (including ball delete) so completion and winner can revert.
 *
 * Rules (aligned with organizer scoring): legal ball = {@see Ball::isLegalDelivery()};
 * an innings ends on max wickets, allocated balls used up ({@see InningsLimits}), or (chase only)
 * runs ≥ target. Every result is decided against the target ({@see ChaseOutcome}), so a revised
 * target is respected.
 *
 * Level scores (docs/SUPER_OVER.md §7.1):
 *  - main innings ended naturally and level → `tie_pending` (scorer picks Super Over or Tie;
 *    a knockout must play one); a cut-short innings completes as a tie;
 *  - Super Over rounds (innings 3–4, 5–6, …) are decided the same way; the latest round decides,
 *    and a round cut short by hand completes as a tie (never a Super Over win);
 *  - a tie the scorer already finished stays finished while the scores stay level.
 */
class MatchCompletionService
{
    public function __construct(
        private readonly InningsStatsService $inningsStats,
    ) {}

    public function evaluate(TournamentMatch $match): void
    {
        if ($match->status === MatchStatusEnum::CANCELLED) {
            return;
        }

        if ($match->status === MatchStatusEnum::COMPLETED && $match->declare_result_type !== null) {
            return;
        }

        $match->loadMissing([
            'innings' => fn ($q) => $q->orderBy('innings_number'),
        ]);

        /** @var Innings|null $inn1 */
        $inn1 = $match->innings->firstWhere('innings_number', 1);
        /** @var Innings|null $inn2 */
        $inn2 = $match->innings->firstWhere('innings_number', 2);
        if (! $inn1 || ! $inn2) {
            return;
        }

        // Finish as Tie during a Super Over closed the open innings by hand: that decision is final.
        if ($match->innings->contains(fn (Innings $i) => $i->end_reason === InningsEndReasonEnum::SUPER_OVER_ABANDONED)) {
            return;
        }

        $main = $this->evaluatePair($match, $inn1, $inn2);
        if ($main === null) {
            $this->reopen($match);

            return;
        }

        if (! $main->tied) {
            $this->complete($match, $this->winnerOf($main, $inn1, $inn2), $main, MatchResultTypeEnum::NORMAL);

            return;
        }

        // Cut short (rain, referee, time, revised target) with the scores level: a plain tie.
        if (! $inn2->endedNaturally()) {
            $this->complete($match, null, $main, MatchResultTypeEnum::TIE);

            return;
        }

        $rounds = $this->superOverRounds($match);
        if ($rounds->isEmpty()) {
            $this->awaitTieDecision($match);

            return;
        }

        $this->evaluateSuperOvers($match, $rounds);
    }

    /**
     * Super Over pairs in order; earlier rounds are tied (or a later round could not exist),
     * so the latest round decides the match.
     *
     * @param  Collection<int, array{0: Innings, 1: Innings|null}>  $rounds
     */
    private function evaluateSuperOvers(TournamentMatch $match, Collection $rounds): void
    {
        $latest = null;
        foreach ($rounds as [$first, $second]) {
            $latest = $second ? $this->evaluatePair($match, $first, $second) : null;
        }

        if ($latest === null) {
            $this->reopen($match);

            return;
        }

        [$first, $second] = $rounds->last();

        // Cut short (rain, referee, time, captain): a part-played round can't crown a winner — plain tie,
        // the same rule as a cut-short main innings.
        if (! $first->endedNaturally() || ! $second->endedNaturally()) {
            $this->complete($match, null, null, MatchResultTypeEnum::TIE);

            return;
        }

        if ($latest->tied) {
            $this->awaitTieDecision($match);

            return;
        }

        $this->complete($match, $this->winnerOf($latest, $first, $second), null, MatchResultTypeEnum::SUPER_OVER);
    }

    /**
     * Syncs both innings' status and returns the chase outcome once both are complete
     * (null while either is still open). The chase target is stored on the innings for
     * Super Overs and computed for the main chase.
     */
    private function evaluatePair(TournamentMatch $match, Innings $first, Innings $second): ?ChaseOutcome
    {
        $firstBalls = $this->orderedBalls($first);
        $firstLimits = InningsLimits::for($match, $first);
        $firstDone = $this->syncStatus($first, $firstBalls, $this->shouldCompleteInnings($match, $first, $firstBalls, $firstLimits, null));

        $target = $firstDone ? $this->chaseTarget($match, $first, $second, $firstBalls) : null;
        if ($second->is_super_over && $second->target !== $target) {
            $second->update(['target' => $target]);
        }

        $secondBalls = $this->orderedBalls($second);
        $secondLimits = InningsLimits::for($match, $second);
        $secondDone = $firstDone && $this->syncStatus(
            $second,
            $secondBalls,
            $this->shouldCompleteInnings($match, $second, $secondBalls, $secondLimits, $target),
        );

        if (! $secondDone) {
            return null;
        }

        $chase = $this->inningsTotals($match, $second, $secondBalls);

        return ChaseOutcome::decide((int) $target, $chase['runs'], $chase['wickets'], $secondLimits);
    }

    private function chaseTarget(TournamentMatch $match, Innings $first, Innings $second, Collection $firstBalls): int
    {
        return (int) $match->chaseTargetFor($second, $this->inningsTotals($match, $first, $firstBalls)['runs']);
    }

    /**
     * Completes or reopens the innings from its balls; a hand-ended innings stays completed.
     *
     * @param  Collection<int, Ball>  $balls
     */
    private function syncStatus(Innings $innings, Collection $balls, bool $shouldComplete): bool
    {
        if ($shouldComplete) {
            if ($innings->status !== InningsStatusEnum::COMPLETED) {
                $innings->update(['status' => InningsStatusEnum::COMPLETED]);
            }
        } elseif ($innings->status === InningsStatusEnum::COMPLETED && ! $this->isManuallyEnded($innings)) {
            $innings->update(['status' => $balls->isNotEmpty() ? InningsStatusEnum::IN_PROGRESS : InningsStatusEnum::NOT_STARTED]);
        }

        return $innings->status === InningsStatusEnum::COMPLETED;
    }

    /**
     * @return Collection<int, array{0: Innings, 1: Innings|null}>
     */
    private function superOverRounds(TournamentMatch $match): Collection
    {
        return $match->innings
            ->filter(fn (Innings $i) => $i->is_super_over)
            ->sortBy('innings_number')
            ->groupBy('super_over_round')
            ->sortKeys()
            ->map(fn (Collection $pair) => [$pair->first(), $pair->count() > 1 ? $pair->last() : null])
            ->values();
    }

    private function winnerOf(ChaseOutcome $outcome, Innings $first, Innings $second): int
    {
        return (int) ($outcome->chasingSideWon ? $second->batting_team_id : $first->batting_team_id);
    }

    private function complete(TournamentMatch $match, ?int $winnerId, ?ChaseOutcome $margin, MatchResultTypeEnum $type): void
    {
        $match->update([
            'status' => MatchStatusEnum::COMPLETED,
            'tie_pending' => false,
            'winning_team_id' => $winnerId,
            // Super Over wins carry no runs/wickets margin; the result copy names the Super Over.
            'win_by_runs' => $winnerId !== null ? $margin?->winByRuns : null,
            'win_by_wickets' => $winnerId !== null ? $margin?->winByWickets : null,
            'result_type' => $type,
        ]);
        // §30.8: graphic command history is preserved on completion so the
        // broadcast operator can re-send post-match graphics without rebuilding
        // the full command list.  Use PurgeOldMatchGraphicCommands artisan
        // command for scheduled cleanup instead.
    }

    /**
     * Scores are level and the scorer must choose: Super Over or Finish as Tie.
     * A tie they already finished stays finished.
     */
    private function awaitTieDecision(TournamentMatch $match): void
    {
        if ($match->status === MatchStatusEnum::COMPLETED && $match->result_type === MatchResultTypeEnum::TIE) {
            return;
        }

        $this->reopen($match, tiePending: true);
    }

    /**
     * Back to in progress with no result. S15: the winner is null (not the toss winner),
     * and MOTM goes too, since it needs a completed match.
     */
    private function reopen(TournamentMatch $match, bool $tiePending = false): void
    {
        $wasCompleted = $match->status === MatchStatusEnum::COMPLETED;
        if (! $wasCompleted && (bool) $match->tie_pending === $tiePending) {
            return;
        }

        $match->update([
            'status' => $wasCompleted ? MatchStatusEnum::IN_PROGRESS : $match->status,
            'tie_pending' => $tiePending,
            'winning_team_id' => null,
            'win_by_runs' => null,
            'win_by_wickets' => null,
            'result_type' => null,
            'player_of_match_user_id' => $wasCompleted ? null : $match->player_of_match_user_id,
        ]);
    }

    /**
     * @return Collection<int, Ball>
     */
    private function orderedBalls(Innings $innings): Collection
    {
        return $innings->balls()->get();
    }

    /**
     * Full innings totals via {@see InningsStatsService::compute()} — single source for
     * runs, wickets, and legal-ball count (replaces the old simplified totalsFromBalls).
     *
     * @return array{runs: int, wickets: int, valid_deliveries: int}
     */
    private function inningsTotals(TournamentMatch $match, Innings $innings, Collection $balls): array
    {
        $stats = $this->inningsStats->compute(
            $balls,
            InningsStatsService::namesFromRelations($balls),
        );
        $cross = InningsStatsService::crossInningsPenaltyRuns($match, $innings);
        $stats = InningsStatsService::applyCrossInningsPenalties($stats, $cross);

        return [
            'runs' => (int) $stats['total_runs'],
            'wickets' => (int) $stats['total_wickets'],
            'valid_deliveries' => (int) $stats['legal_balls'],
        ];
    }

    /**
     * A chase passes its target; the first innings passes null.
     *
     * @param  Collection<int, Ball>  $balls
     */
    private function shouldCompleteInnings(
        TournamentMatch $match,
        Innings $innings,
        Collection $balls,
        InningsLimits $limits,
        ?int $chaseTarget,
    ): bool {
        if ($balls->isEmpty()) {
            return false;
        }

        $t = $this->inningsTotals($match, $innings, $balls);

        return $limits->isAllOut($t['wickets'])
            || $limits->ballsUsedUp($t['valid_deliveries'])
            || ($chaseTarget !== null && $t['runs'] >= $chaseTarget);
    }

    /** Innings ended via organizer action (InningsLifecycleService) — do not auto-revert. */
    private function isManuallyEnded(Innings $innings): bool
    {
        return $innings->end_reason !== null;
    }
}
