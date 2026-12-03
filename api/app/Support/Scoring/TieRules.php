<?php

namespace App\Support\Scoring;

use App\Enums\Event\InningsStatusEnum;
use App\Models\Innings;
use App\Models\TournamentMatch;
use Illuminate\Support\Collection;

/**
 * What a level result may lead to for one match. Level scores always ask the scorer
 * (Super Over or tie); a knockout fixture must play round 1 before it can stop as a tie.
 */
final class TieRules
{
    public const DEFAULT_SUPER_OVER_BALLS = 6;

    private function __construct(
        public readonly bool $isKnockout,
        private readonly int $defaultBalls,
    ) {}

    public static function for(TournamentMatch $match): self
    {
        return new self(
            isKnockout: (bool) $match->is_knockout,
            defaultBalls: (int) ($match->super_over_balls ?? self::DEFAULT_SUPER_OVER_BALLS),
        );
    }

    /**
     * Whether the scorer may stop and record a tie after `$roundsPlayed` Super Over rounds.
     * Knockouts must play round 1; later rounds may stop.
     */
    public function canFinishAsTie(int $roundsPlayed): bool
    {
        return $roundsPlayed >= 1 || ! $this->isKnockout;
    }

    /**
     * Super Over rounds fully played: a round still in progress doesn't count, so a knockout
     * can't be stopped as a tie halfway through round 1.
     *
     * @param  Collection<int, Innings>  $innings
     */
    public static function roundsPlayed(Collection $innings): int
    {
        return $innings
            ->filter(fn (Innings $i) => $i->is_super_over)
            ->groupBy(fn (Innings $i) => $i->phase())
            ->filter(fn (Collection $round) => $round->every(fn (Innings $i) => $i->status === InningsStatusEnum::COMPLETED))
            ->count();
    }

    /** Balls to pre-fill in Super Over setup: last round's, else 6. The scorer picks the length when the tie comes. */
    public function defaultBalls(): int
    {
        return $this->defaultBalls;
    }
}
