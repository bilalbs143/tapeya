<?php

namespace App\Support\Scoring;

use App\Models\Innings;
use App\Models\TournamentMatch;

/**
 * How long one innings can run: legal balls and wickets.
 *
 * Single source for the limits that used to be inlined as `overs × 6` and
 * `players_per_side − 1` across completion, match state, standings and the live feed.
 * The innings argument is where per-innings overrides (Super Over) plug in.
 */
final class InningsLimits
{
    public const BALLS_PER_OVER = 6;

    private const DEFAULT_OVERS = 20;

    private function __construct(
        public readonly int $maxBalls,
        public readonly int $maxWickets,
    ) {}

    public static function for(TournamentMatch $match, ?Innings $innings = null): self
    {
        $overs = max(1, (int) ($match->overs ?: self::DEFAULT_OVERS));
        $playersPerSide = max(1, (int) ($match->players_per_side ?: 11));

        $matchWickets = max(0, $playersPerSide - 1);

        // Super Over innings carry their own limits; normal innings leave them null.
        return new self(
            maxBalls: max(1, $innings?->max_balls ?? $overs * self::BALLS_PER_OVER),
            maxWickets: min($matchWickets, $innings?->max_wickets ?? $matchWickets),
        );
    }

    public function isAllOut(int $wickets): bool
    {
        return $this->maxWickets > 0 && $wickets >= $this->maxWickets;
    }

    public function ballsUsedUp(int $legalBalls): bool
    {
        return $legalBalls >= $this->maxBalls;
    }

    public function ballsRemaining(int $legalBalls): int
    {
        return max(0, $this->maxBalls - $legalBalls);
    }

    /** Whole overs in the quota (for display / feeds); a partial last over rounds up. */
    public function oversLimit(): int
    {
        return (int) ceil($this->maxBalls / self::BALLS_PER_OVER);
    }
}
