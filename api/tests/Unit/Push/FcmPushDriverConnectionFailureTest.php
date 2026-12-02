<?php

namespace Tests\Unit\Push;

use App\Services\Push\Drivers\FcmPushDriver;
use App\Settings\PushSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Mockery;
use Tests\TestCase;

class FcmPushDriverConnectionFailureTest extends TestCase
{
    public function test_a_dropped_connection_counts_as_failure_instead_of_crashing_the_batch(): void
    {
        $settings = Mockery::mock(PushSettings::class)->makePartial();
        $settings->fcmProjectId = 'demo';
        $settings->fcmServiceAccountJson = '{}';
        Cache::put('fcm_access_token_'.config('app.env'), 'token', 60);

        $calls = 0;
        Http::fake(function () use (&$calls) {
            return ++$calls === 1
                ? Http::failedConnection('cURL error 28: timed out')
                : Http::response(['name' => 'ok']);
        });

        $result = (new FcmPushDriver($settings))->sendToTokens(['tok-a', 'tok-b'], 'Hi', 'Body');

        $this->assertSame(1, $result['success_count']);
        $this->assertSame(1, $result['failure_count']);
        $this->assertSame([], $result['invalid_tokens']);
    }
}
