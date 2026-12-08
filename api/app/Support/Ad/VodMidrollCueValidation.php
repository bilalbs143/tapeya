<?php

namespace App\Support\Ad;

use App\Rules\AdMidrollCuesSec;
use App\Settings\AdsSettings;

/** Shared FormRequest rules for admin highlight / drama episode mid-roll cues. */
final class VodMidrollCueValidation
{
    /**
     * @return array<string, list<mixed>>
     */
    public static function rules(): array
    {
        $minFirst = app(AdsSettings::class)->vodMidrollCuePolicy()['minFirstCueSec'];

        return [
            'ad_midroll_cues_sec' => ['nullable', 'array', 'max:12', new AdMidrollCuesSec],
            'ad_midroll_cues_sec.*' => ['integer', 'min:'.$minFirst, 'max:86400'],
        ];
    }
}
