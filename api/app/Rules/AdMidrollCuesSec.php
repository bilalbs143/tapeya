<?php

namespace App\Rules;

use App\Settings\AdsSettings;
use App\Support\Ad\VodMidrollCueScheduler;
use Closure;
use Illuminate\Contracts\Validation\DataAwareRule;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Validates admin mid-roll cue overrides against Ads system settings policy.
 * Empty array = explicit none (allowed). Null is handled by nullable field rules.
 */
class AdMidrollCuesSec implements DataAwareRule, ValidationRule
{
    /** @var array<string, mixed> */
    private array $data = [];

    /**
     * @param  array<string, mixed>  $data
     */
    public function setData(array $data): static
    {
        $this->data = $data;

        return $this;
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null) {
            return;
        }

        if (! is_array($value)) {
            $fail('Mid-roll cues must be a list of seconds.');

            return;
        }

        if ($value === []) {
            return;
        }

        if (count($value) > 12) {
            $fail('At most 12 mid-roll cues are allowed.');

            return;
        }

        $policy = app(AdsSettings::class)->vodMidrollCuePolicy();
        $cues = VodMidrollCueScheduler::normalizeList($value);

        if ($cues === []) {
            $fail('Mid-roll cues must be positive integers (seconds).');

            return;
        }

        $minFirst = $policy['minFirstCueSec'];
        foreach ($cues as $cue) {
            if ($cue < $minFirst) {
                $fail("Each mid-roll cue must be at least {$minFirst} seconds.");

                return;
            }
        }

        $minGap = $policy['minGapSec'];
        for ($i = 1, $n = count($cues); $i < $n; $i++) {
            if ($minGap > $cues[$i] - $cues[$i - 1]) {
                $fail("Mid-roll cues need at least {$minGap} seconds between each other.");

                return;
            }
        }

        $durationRaw = $this->data['duration_seconds'] ?? null;
        $duration = is_numeric($durationRaw) ? (int) $durationRaw : null;
        if ($duration !== null && $duration > 0) {
            $maxCue = $duration - $policy['tailBufferSec'];
            foreach ($cues as $cue) {
                if ($cue > $maxCue) {
                    $fail("Mid-roll cue {$cue}s is too close to the end (duration {$duration}s).");

                    return;
                }
            }
        }
    }
}
