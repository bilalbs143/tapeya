<?php

namespace App\Models;

use App\Support\Award\AwardCache;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AwardSponsor extends BaseModel
{
    protected static function booted(): void
    {
        // Public documents are cached; see AwardCache.
        static::saved(fn (self $model) => AwardCache::invalidate($model->show_id));
        static::deleted(fn (self $model) => AwardCache::invalidate($model->show_id));
    }

    protected $fillable = [
        'show_id',
        'category_id',
        'name',
        'logo_path',
        'url',
        'sort_order',
    ];

    protected $casts = [
        'sort_order' => 'integer',
    ];

    public function show(): BelongsTo
    {
        return $this->belongsTo(AwardShow::class, 'show_id');
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(AwardCategory::class, 'category_id');
    }
}
