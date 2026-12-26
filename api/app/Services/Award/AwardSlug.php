<?php

namespace App\Services\Award;

use App\Models\AwardShow;
use Illuminate\Support\Str;

final class AwardSlug
{
    public static function unique(?string $candidate, string $fallback, ?int $ignoreId = null): string
    {
        $base = Str::slug($candidate !== null && trim($candidate) !== '' ? $candidate : $fallback);
        if ($base === '') {
            $base = 'awards';
        }
        $base = Str::limit($base, 180, '');

        $slug = $base;
        $i = 2;
        while (
            AwardShow::query()
                ->where('slug', $slug)
                ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))
                ->exists()
        ) {
            $slug = $base.'-'.$i;
            $i++;
        }

        return $slug;
    }
}
