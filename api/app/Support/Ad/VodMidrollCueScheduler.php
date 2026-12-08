<?php

namespace App\Support\Ad;

/**
 * Resolve VOD mid-roll cue times (seconds).
 *
 * - null overrides → duration defaults (from AdsSettings / policy)
 * - [] overrides → explicitly no mid-rolls
 * - non-empty → sanitized overrides
 */
final class VodMidrollCueScheduler
{
    /** Built-in fallbacks when settings are unavailable (unit tests / early boot). */
    public const DEFAULT_INTERVAL_SEC = 480;

    public const DEFAULT_MIN_DURATION_SEC = 480;

    public const TAIL_BUFFER_SEC = 60;

    public const DEFAULT_MAX_CUES = 3;

    public const MIN_FIRST_CUE_SEC = 60;

    public const MIN_GAP_SEC = 120;

    /**
     * @param  list<int|float|string>|null  $overrideCuesSec  null = defaults; [] = none
     * @param  array{
     *   intervalSec?: int,
     *   minDurationSec?: int,
     *   tailBufferSec?: int,
     *   maxCues?: int,
     *   minFirstCueSec?: int,
     *   minGapSec?: int
     * }|null  $policy  from AdsSettings::vodMidrollCuePolicy(); null uses class constants
     * @return list<int>
     */
    public static function resolve(?array $overrideCuesSec, ?int $durationSeconds, ?array $policy = null): array
    {
        $policy = self::normalizePolicy($policy);

        if ($overrideCuesSec !== null) {
            return self::sanitizeOverrides(
                self::normalizeList($overrideCuesSec),
                $durationSeconds,
                $policy,
            );
        }

        if ($durationSeconds === null || $durationSeconds < $policy['minDurationSec']) {
            return [];
        }

        $cues = [];
        $cue = $policy['intervalSec'];
        $lastAllowed = $durationSeconds - $policy['tailBufferSec'];
        while ($cue <= $lastAllowed && count($cues) < $policy['maxCues']) {
            $cues[] = $cue;
            $cue += $policy['intervalSec'];
        }

        return $cues;
    }

    /**
     * Whether the wire field means "use defaults when duration is known".
     */
    public static function usesAutoDefaults(?array $overrideCuesSec): bool
    {
        return $overrideCuesSec === null;
    }

    /**
     * @param  list<int|float|string>|null  $raw
     * @return list<int>
     */
    public static function normalizeList(?array $raw): array
    {
        if ($raw === null || $raw === []) {
            return [];
        }

        $out = [];
        foreach ($raw as $value) {
            if (is_string($value) && trim($value) === '') {
                continue;
            }
            if (! is_numeric($value)) {
                continue;
            }
            $sec = (int) round((float) $value);
            if ($sec > 0) {
                $out[] = $sec;
            }
        }

        $out = array_values(array_unique($out));
        sort($out);

        return $out;
    }

    /**
     * @param  array{
     *   intervalSec?: int,
     *   minDurationSec?: int,
     *   tailBufferSec?: int,
     *   maxCues?: int,
     *   minFirstCueSec?: int,
     *   minGapSec?: int
     * }|null  $policy
     * @return array{
     *   intervalSec: int,
     *   minDurationSec: int,
     *   tailBufferSec: int,
     *   maxCues: int,
     *   minFirstCueSec: int,
     *   minGapSec: int
     * }
     */
    public static function normalizePolicy(?array $policy): array
    {
        return [
            'intervalSec' => max(60, (int) ($policy['intervalSec'] ?? self::DEFAULT_INTERVAL_SEC)),
            'minDurationSec' => max(60, (int) ($policy['minDurationSec'] ?? self::DEFAULT_MIN_DURATION_SEC)),
            'tailBufferSec' => max(0, (int) ($policy['tailBufferSec'] ?? self::TAIL_BUFFER_SEC)),
            'maxCues' => max(1, (int) ($policy['maxCues'] ?? self::DEFAULT_MAX_CUES)),
            'minFirstCueSec' => max(1, (int) ($policy['minFirstCueSec'] ?? self::MIN_FIRST_CUE_SEC)),
            'minGapSec' => max(1, (int) ($policy['minGapSec'] ?? self::MIN_GAP_SEC)),
        ];
    }

    /**
     * @param  list<int>  $cues
     * @param  array{
     *   intervalSec: int,
     *   minDurationSec: int,
     *   tailBufferSec: int,
     *   maxCues: int,
     *   minFirstCueSec: int,
     *   minGapSec: int
     * }  $policy
     * @return list<int>
     */
    private static function sanitizeOverrides(array $cues, ?int $durationSeconds, array $policy): array
    {
        $cues = self::filterAgainstDuration($cues, $durationSeconds, $policy['tailBufferSec']);
        $minFirst = $policy['minFirstCueSec'];
        $cues = array_values(array_filter(
            $cues,
            static fn (int $cue): bool => $cue >= $minFirst,
        ));

        $minGap = $policy['minGapSec'];
        $out = [];
        foreach ($cues as $cue) {
            if ($out === [] || ($cue - $out[array_key_last($out)]) >= $minGap) {
                $out[] = $cue;
            }
        }

        return $out;
    }

    /**
     * @param  list<int>  $cues
     * @return list<int>
     */
    private static function filterAgainstDuration(array $cues, ?int $durationSeconds, int $endBufferSec): array
    {
        if ($durationSeconds === null || $durationSeconds <= 0) {
            return $cues;
        }

        $maxCue = $durationSeconds - $endBufferSec;

        return array_values(array_filter(
            $cues,
            static fn (int $cue): bool => $cue > 0 && $cue <= $maxCue,
        ));
    }
}
