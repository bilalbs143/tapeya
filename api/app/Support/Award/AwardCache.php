<?php

namespace App\Support\Award;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Short-lived cache for the public Fan Awards documents (hub + show page).
 *
 * Every write to a show or its categories / nominees / sponsors bumps that show's version
 * after the transaction commits, so the next read rebuilds. The TTL only bounds how late the
 * hub's time-based `voting_open` flag can flip (the show page works it out on every read).
 */
final class AwardCache
{
    public const TTL_SECONDS = 30;

    private const HUB_KEY = 'awards:hub';

    /**
     * @template T
     *
     * @param  callable(): T  $build
     * @return T
     */
    public static function document(int $showId, callable $build): mixed
    {
        $version = (int) Cache::get(self::versionKey($showId), 0);

        return Cache::remember("awards:doc:{$showId}:{$version}", self::TTL_SECONDS, $build);
    }

    /**
     * @template T
     *
     * @param  callable(): T  $build
     * @return T
     */
    public static function hub(callable $build): mixed
    {
        return Cache::remember(self::HUB_KEY, self::TTL_SECONDS, $build);
    }

    /** Invalidate a show's document (and the hub) once the current transaction commits. */
    public static function invalidate(?int $showId): void
    {
        if (! $showId) {
            return;
        }

        DB::afterCommit(function () use ($showId) {
            $key = self::versionKey($showId);
            Cache::add($key, 0, now()->addDays(30));
            Cache::increment($key);
            Cache::forget(self::HUB_KEY);
        });
    }

    private static function versionKey(int $showId): string
    {
        return "awards:doc-version:{$showId}";
    }
}
