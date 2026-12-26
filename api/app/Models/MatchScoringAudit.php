<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MatchScoringAudit extends Model
{
    protected $fillable = [
        'tournament_match_id',
        'user_id',
        'action',
        'ball_id',
        'meta',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'meta' => 'array',
        ];
    }

    /** Whether a ball the app sent with this key was saved and has since been deleted. */
    public static function deletedBallKey(Innings $innings, string $clientKey): bool
    {
        return self::query()
            ->where('tournament_match_id', $innings->match_id)
            ->whereIn('action', ['delete_ball', 'delete_last_ball'])
            ->where('meta->innings_id', $innings->id)
            ->where('meta->client_key', $clientKey)
            ->exists();
    }

    public function match(): BelongsTo
    {
        return $this->belongsTo(TournamentMatch::class, 'tournament_match_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function ball(): BelongsTo
    {
        return $this->belongsTo(Ball::class);
    }
}
