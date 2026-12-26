<?php

namespace App\Models;

use App\Enums\Award\AwardCategoryIconEnum;
use App\Enums\Award\AwardDecisionModeEnum;
use App\Support\Award\AwardCache;
use App\Support\Award\AwardIconSvg;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property AwardDecisionModeEnum $decision_mode
 * @property ?AwardCategoryIconEnum $icon
 * @property ?string $icon_svg
 * @property ?string $color
 */
class AwardCategory extends BaseModel
{
    protected static function booted(): void
    {
        static::saving(function (self $model) {
            if ($model->icon !== AwardCategoryIconEnum::CUSTOM) {
                $model->icon_svg = null;
            }
        });
        // Public documents are cached; see AwardCache.
        static::saved(fn (self $model) => AwardCache::invalidate($model->show_id));
        static::deleted(fn (self $model) => AwardCache::invalidate($model->show_id));
    }

    protected $fillable = [
        'show_id',
        'title',
        'description',
        'stage_artwork_path',
        'icon',
        'icon_svg',
        'color',
        'decision_mode',
        'sort_order',
        'revealed_at',
    ];

    protected $casts = [
        'icon' => AwardCategoryIconEnum::class,
        'decision_mode' => AwardDecisionModeEnum::class,
        'sort_order' => 'integer',
        'revealed_at' => 'datetime',
    ];

    /** Whatever writes it, only a cleaned icon is stored. */
    protected function iconSvg(): Attribute
    {
        return Attribute::make(set: fn (?string $svg) => $svg === null ? null : AwardIconSvg::clean($svg));
    }

    public function show(): BelongsTo
    {
        return $this->belongsTo(AwardShow::class, 'show_id');
    }

    public function nominees(): HasMany
    {
        return $this->hasMany(AwardNominee::class, 'category_id')->orderBy('sort_order')->orderBy('id');
    }

    public function votes(): HasMany
    {
        return $this->hasMany(AwardVote::class, 'category_id');
    }

    public function sponsors(): HasMany
    {
        return $this->hasMany(AwardSponsor::class, 'category_id')->orderBy('sort_order')->orderBy('id');
    }

    public function isFanVote(): bool
    {
        return $this->decision_mode === AwardDecisionModeEnum::FAN_VOTE;
    }
}
