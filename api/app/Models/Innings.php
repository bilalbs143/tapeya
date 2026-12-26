<?php

namespace App\Models;

use App\Enums\Event\InningsEndedByEnum;
use App\Enums\Event\InningsEndReasonEnum;
use App\Enums\Event\InningsStatusEnum;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Innings extends BaseModel
{
    protected $table = 'innings';

    protected $fillable = [
        'match_id',
        'innings_number',
        'is_super_over',
        'super_over_round',
        'max_balls',
        'max_wickets',
        'target',
        'batting_team_id',
        'bowling_team_id',
        'status',
        'end_reason',
        'ended_by',
        'end_comments',
        'points_awarded_each',
    ];

    protected function casts(): array
    {
        return [
            'status' => InningsStatusEnum::class,
            'end_reason' => InningsEndReasonEnum::class,
            'ended_by' => InningsEndedByEnum::class,
            'points_awarded_each' => 'boolean',
            'is_super_over' => 'boolean',
            'super_over_round' => 'integer',
            'max_balls' => 'integer',
            'max_wickets' => 'integer',
            'target' => 'integer',
        ];
    }

    public function match(): BelongsTo
    {
        return $this->belongsTo(TournamentMatch::class, 'match_id');
    }

    public function battingTeam(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'batting_team_id');
    }

    public function bowlingTeam(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'bowling_team_id');
    }

    public function balls(): HasMany
    {
        return $this->hasMany(Ball::class, 'innings_id')
            ->orderBy('over')
            ->orderBy('ball_in_over')
            ->orderBy('id');  // tiebreaker: NB (lower id) always before its free-hit delivery
    }

    /**
     * Hold this innings until the transaction ends, so two scorers' changes run one after the other.
     * Call first inside a transaction; anything read before it may be out of date, so both models reload.
     */
    public function lockForScoring(TournamentMatch $match): void
    {
        self::query()->whereKey($this->getKey())->lockForUpdate()->first();
        $this->refresh();
        $match->refresh();
    }

    /**
     * The main match only — Super Over innings decide a tie but stay out of career stats,
     * match player aggregates and NRR (docs/SUPER_OVER.md §7.5).
     */
    public function scopeMainMatch(Builder $query): void
    {
        $query->where($query->qualifyColumn('is_super_over'), false);
    }

    /** Which part of the match this innings belongs to: 0 for the main match, else its Super Over round. */
    public function phase(): int
    {
        return $this->is_super_over ? (int) $this->super_over_round : 0;
    }

    /** Even innings chase the one before them: 2 chases 1, 4 chases 3 (Super Over), and so on. */
    public function isChase(): bool
    {
        return $this->innings_number % 2 === 0;
    }

    /** Auto-completed by the scoring engine, or ended by hand with a scoring reason. */
    public function endedNaturally(): bool
    {
        return $this->end_reason === null || $this->end_reason->endsNaturally();
    }

    public function breaks(): HasMany
    {
        return $this->hasMany(MatchBreak::class, 'innings_id');
    }
}
