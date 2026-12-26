<?php

namespace App\Models;

use App\Support\Award\AwardCache;
use App\Support\Media\MediaDisk;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AwardNominee extends BaseModel
{
    protected static function booted(): void
    {
        // Public documents are cached; see AwardCache.
        static::saved(fn (self $model) => AwardCache::invalidate($model->category?->show_id));
        static::deleted(fn (self $model) => AwardCache::invalidate($model->category?->show_id));
    }

    protected $fillable = [
        'category_id',
        'user_id',
        'sort_order',
        'display_name',
        'avatar_path',
        'opted_out_at',
        'vote_count',
        'rank',
        'is_winner',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'opted_out_at' => 'datetime',
        'vote_count' => 'integer',
        'rank' => 'integer',
        'is_winner' => 'boolean',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(AwardCategory::class, 'category_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function votes(): HasMany
    {
        return $this->hasMany(AwardVote::class, 'nominee_id');
    }

    public function isOptedOut(): bool
    {
        return $this->opted_out_at !== null;
    }

    public function hasSnapshot(): bool
    {
        return $this->display_name !== null;
    }

    /** Copy the user's current name / avatar onto the row (roster freeze). */
    public function takeSnapshot(): void
    {
        $user = $this->user;
        if ($user === null) {
            return;
        }

        $this->display_name = self::displayNameFor($user);
        $this->avatar_path = $user->avatar;
    }

    /** Ballot name: snapshot once frozen, live account before that. */
    public function resolvedDisplayName(): string
    {
        if ($this->hasSnapshot()) {
            return (string) $this->display_name;
        }

        return $this->user ? self::displayNameFor($this->user) : '';
    }

    public function resolvedAvatarUrl(): ?string
    {
        $path = $this->hasSnapshot() ? $this->avatar_path : $this->user?->avatar;

        return MediaDisk::url($path);
    }

    public static function displayNameFor(User $user): string
    {
        $name = trim((string) $user->name);

        return $name !== '' ? $name : trim((string) $user->nickname);
    }
}
