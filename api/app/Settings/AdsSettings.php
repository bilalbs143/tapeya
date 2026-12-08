<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

/**
 * Global ads kill switch + feed density + VOD mid-roll schedule defaults.
 * Editable from Admin → System Settings → Ads.
 */
class AdsSettings extends Settings
{
    /** 1 = ads on, 0 = kill switch (no injection / no live takes). */
    public int $enabled;

    /** Default insert every N organic items when campaign omits override. */
    public int $slotEveryN;

    /** Skip ads when organic page has fewer than this many items. */
    public int $minOrganicBeforeAd;

    /** Max sponsored items merged into one feed response. */
    public int $maxAdsPerResponse;

    /** Default spacing between auto mid-roll cues (seconds). */
    public int $vodMidrollIntervalSec;

    /** Content shorter than this gets no auto mid-rolls (seconds). */
    public int $vodMidrollMinDurationSec;

    /** Do not place a cue within this many seconds of the end. */
    public int $vodMidrollTailBufferSec;

    /** Cap on auto-generated mid-roll cues. */
    public int $vodMidrollMaxCues;

    /** Earliest allowed override / first cue (seconds). */
    public int $vodMidrollMinFirstCueSec;

    /** Minimum gap between override cues (seconds). */
    public int $vodMidrollMinGapSec;

    public static function group(): string
    {
        return 'ads';
    }

    public function isEnabled(): bool
    {
        return $this->enabled === 1;
    }

    /**
     * @return array{
     *   intervalSec: int,
     *   minDurationSec: int,
     *   tailBufferSec: int,
     *   maxCues: int,
     *   minFirstCueSec: int,
     *   minGapSec: int
     * }
     */
    public function vodMidrollCuePolicy(): array
    {
        return [
            'intervalSec' => max(60, $this->vodMidrollIntervalSec),
            'minDurationSec' => max(60, $this->vodMidrollMinDurationSec),
            'tailBufferSec' => max(0, $this->vodMidrollTailBufferSec),
            'maxCues' => max(1, $this->vodMidrollMaxCues),
            'minFirstCueSec' => max(1, $this->vodMidrollMinFirstCueSec),
            'minGapSec' => max(1, $this->vodMidrollMinGapSec),
        ];
    }
}
