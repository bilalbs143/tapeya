<?php

namespace App\Models;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Support\Award\AwardCache;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Spatie\QueryBuilder\AllowedFilter;

/**
 * Fan Awards show (docs/FAN_AWARDS_DESIGN.md). To reuse one, duplicate it (AwardShowDuplicator).
 *
 * @property AwardShowStatusEnum $status
 */
class AwardShow extends BaseModel
{
    protected static function booted(): void
    {
        // Public documents are cached; see AwardCache.
        static::saved(fn (self $model) => AwardCache::invalidate($model->id));
        static::deleted(fn (self $model) => AwardCache::invalidate($model->id));
    }

    protected $fillable = [
        'name',
        'slug',
        'description',
        'cover_path',
        'stage_artwork_path',
        'theme',
        'status',
        'voting_opens_at',
        'voting_closes_at',
        'announced_at',
        'sections',
        'ceremony_enabled',
        'hub_priority',
        'created_by',
    ];

    protected $casts = [
        'theme' => 'array',
        'sections' => 'array',
        'ceremony_enabled' => 'boolean',
        'hub_priority' => 'integer',
        'status' => AwardShowStatusEnum::class,
        'voting_opens_at' => 'datetime',
        'voting_closes_at' => 'datetime',
        'announced_at' => 'datetime',
        'voting_notified_at' => 'datetime',
    ];

    protected function votingOpensAt(): Attribute
    {
        return Attribute::set($this->toStoredInstant(...));
    }

    protected function votingClosesAt(): Attribute
    {
        return Attribute::set($this->toStoredInstant(...));
    }

    /** The `datetime` cast drops an offset such as +05:00 instead of converting it, so convert first. */
    private function toStoredInstant(mixed $value): ?string
    {
        return $value ? $this->fromDateTime(Carbon::parse($value)->setTimezone(config('app.timezone'))) : null;
    }

    public static function getFilters(): array
    {
        return [
            AllowedFilter::exact('id'),
            AllowedFilter::exact('status'),
            AllowedFilter::partial('name'),
            AllowedFilter::callback('search', function (Builder $query, $value) {
                $term = '%'.mb_strtolower(trim((string) $value)).'%';
                $query->where(fn (Builder $q) => $q
                    ->whereRaw('LOWER(name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(slug) LIKE ?', [$term]));
            }),
        ];
    }

    public static function getSorts(): array
    {
        return ['id', 'name', 'status', 'hub_priority', 'voting_opens_at', 'created_at', 'updated_at'];
    }

    public function categories(): HasMany
    {
        return $this->hasMany(AwardCategory::class, 'show_id')->orderBy('sort_order')->orderBy('id');
    }

    public function sponsors(): HasMany
    {
        return $this->hasMany(AwardSponsor::class, 'show_id')->orderBy('sort_order')->orderBy('id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** Shows visible on the public hub: everything past draft. */
    public function scopePublicVisible(Builder $query): Builder
    {
        return $query->where('status', '!=', AwardShowStatusEnum::DRAFT->value);
    }

    public function hasFanVoteCategories(): bool
    {
        return $this->categories()->where('decision_mode', AwardDecisionModeEnum::FAN_VOTE->value)->exists();
    }

    /**
     * Voting is open only when the status is voting_open and now is inside the window (when set).
     */
    public function isVotingWindowOpen(?\DateTimeInterface $at = null): bool
    {
        if ($this->status !== AwardShowStatusEnum::VOTING_OPEN) {
            return false;
        }

        $now = $at ? Carbon::instance($at) : now();

        if ($this->voting_opens_at && $now->lt($this->voting_opens_at)) {
            return false;
        }

        if ($this->voting_closes_at && $now->gte($this->voting_closes_at)) {
            return false;
        }

        return true;
    }

    /** Whether any winner is public yet: a ceremony show is announced before its first reveal. */
    public function resultsVisible(): bool
    {
        if ($this->status === AwardShowStatusEnum::ANNOUNCED && $this->ceremony_enabled) {
            return $this->categories()->whereNotNull('revealed_at')->exists();
        }

        return $this->status->hasResults();
    }

    /** Whether results of a category may be shown publicly (announce + ceremony reveal). */
    public function categoryResultsVisible(AwardCategory $category): bool
    {
        if (! $this->status->hasResults()) {
            return false;
        }

        return ! $this->ceremony_enabled || $category->revealed_at !== null;
    }
}
