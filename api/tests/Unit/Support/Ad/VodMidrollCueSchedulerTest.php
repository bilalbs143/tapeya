<?php

namespace Tests\Unit\Support\Ad;

use App\Support\Ad\VodMidrollCueScheduler;
use PHPUnit\Framework\TestCase;

class VodMidrollCueSchedulerTest extends TestCase
{
    public function test_overrides_win_and_are_sorted_unique(): void
    {
        $cues = VodMidrollCueScheduler::resolve([900, 120, '120', 0, -5], 1_200);

        $this->assertSame([120, 900], $cues);
    }

    public function test_overrides_drop_cues_too_close_to_end(): void
    {
        $cues = VodMidrollCueScheduler::resolve([100, 580], 600);

        $this->assertSame([100], $cues);
    }

    public function test_overrides_enforce_min_first_and_gap(): void
    {
        $this->assertSame([], VodMidrollCueScheduler::resolve([30, 40, 50], 600));
        $this->assertSame([60, 180], VodMidrollCueScheduler::resolve([60, 100, 180], 600));
    }

    public function test_default_rules_for_long_content(): void
    {
        $this->assertSame([480], VodMidrollCueScheduler::resolve(null, 600));
        $this->assertSame([480, 960, 1_440], VodMidrollCueScheduler::resolve(null, 2_000));
    }

    public function test_null_uses_defaults_empty_array_means_none(): void
    {
        $this->assertSame([], VodMidrollCueScheduler::resolve(null, null));
        $this->assertSame([], VodMidrollCueScheduler::resolve(null, 479));
        $this->assertSame([], VodMidrollCueScheduler::resolve([], 900));
        $this->assertTrue(VodMidrollCueScheduler::usesAutoDefaults(null));
        $this->assertFalse(VodMidrollCueScheduler::usesAutoDefaults([]));
        $this->assertFalse(VodMidrollCueScheduler::usesAutoDefaults([120]));
    }

    public function test_custom_policy_drives_auto_schedule(): void
    {
        $policy = [
            'intervalSec' => 300,
            'minDurationSec' => 300,
            'tailBufferSec' => 30,
            'maxCues' => 2,
            'minFirstCueSec' => 90,
            'minGapSec' => 180,
        ];

        $this->assertSame([], VodMidrollCueScheduler::resolve(null, 299, $policy));
        $this->assertSame([300], VodMidrollCueScheduler::resolve(null, 400, $policy));
        $this->assertSame([300, 600], VodMidrollCueScheduler::resolve(null, 900, $policy));
        $this->assertSame([300, 600], VodMidrollCueScheduler::resolve(null, 2_000, $policy));
    }

    public function test_custom_policy_sanitizes_overrides(): void
    {
        $policy = [
            'intervalSec' => 480,
            'minDurationSec' => 480,
            'tailBufferSec' => 60,
            'maxCues' => 3,
            'minFirstCueSec' => 90,
            'minGapSec' => 200,
        ];

        $this->assertSame([], VodMidrollCueScheduler::resolve([60, 80], 900, $policy));
        $this->assertSame([90, 300], VodMidrollCueScheduler::resolve([90, 150, 300], 900, $policy));
    }
}
