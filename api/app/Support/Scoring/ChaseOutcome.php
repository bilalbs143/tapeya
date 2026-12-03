<?php

namespace App\Support\Scoring;

/**
 * Result of a completed chase, decided against the target — not raw totals — so a
 * revised (DLS) target is respected: reaching it wins, finishing on par (target − 1) ties.
 */
final class ChaseOutcome
{
    private function __construct(
        public readonly bool $chasingSideWon,
        public readonly bool $tied,
        public readonly ?int $winByRuns,
        public readonly ?int $winByWickets,
    ) {}

    public static function decide(int $target, int $chaseRuns, int $chaseWickets, InningsLimits $limits): self
    {
        if ($chaseRuns >= $target) {
            return new self(true, false, null, max(0, $limits->maxWickets - $chaseWickets));
        }

        $par = $target - 1;
        if ($chaseRuns === $par) {
            return new self(false, true, null, null);
        }

        return new self(false, false, $par - $chaseRuns, null);
    }

    public function defendingSideWon(): bool
    {
        return ! $this->chasingSideWon && ! $this->tied;
    }
}
