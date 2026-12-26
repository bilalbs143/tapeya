<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Insert-only fan vote. Tallies use SUM(weight).
 */
class AwardVote extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = [
        'category_id',
        'nominee_id',
        'user_id',
        'device_key',
        'weight',
        'platform',
    ];

    protected $hidden = ['device_key'];

    protected $casts = [
        'weight' => 'integer',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(AwardCategory::class, 'category_id');
    }

    public function nominee(): BelongsTo
    {
        return $this->belongsTo(AwardNominee::class, 'nominee_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
