<?php

namespace Tests\Feature\Auth;

use App\Http\Middleware\ThrottleAuthRegisterGlobal;
use App\Models\User;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class AuthRateLimitTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        config([
            'app.debug' => true,
            // Local .env may enable Turnstile; rate-limit tests isolate throttle only.
            'turnstile.secret_key' => '',
        ]);
        $this->clearAuthRegisterLimiters();
    }

    public function test_register_is_throttled_per_ip(): void
    {
        $this->clearAuthRegisterLimiters();

        for ($i = 1; $i <= 5; $i++) {
            $this->postJson('/api/v1/auth/register', [
                'name' => 'Test User',
                'nickname' => 'Tester',
                'phone' => sprintf('+9230012345%02d', $i),
            ])->assertSuccessful();
        }

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Test User',
            'nickname' => 'Tester',
            'phone' => '+923001234599',
        ])->assertStatus(429);
    }

    public function test_register_is_throttled_globally(): void
    {
        $this->clearAuthRegisterLimiters();

        for ($i = 0; $i < ThrottleAuthRegisterGlobal::MAX_ATTEMPTS; $i++) {
            RateLimiter::hit(ThrottleAuthRegisterGlobal::KEY, ThrottleAuthRegisterGlobal::DECAY_SECONDS);
        }

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Test User',
            'nickname' => 'Tester',
            'phone' => '+923001234500',
        ])->assertStatus(429);
    }

    public function test_failed_captcha_does_not_consume_global_register_budget(): void
    {
        $this->clearAuthRegisterLimiters();
        config(['turnstile.secret_key' => 'test-secret']);
        Http::fake();

        $ipKey = md5('auth-register-ip'.'auth-register:ip:127.0.0.1');

        // 30 captcha failures (clearing only per-IP so we are not blocked by that bucket).
        for ($i = 0; $i < 30; $i++) {
            RateLimiter::clear($ipKey);
            $this->postJson('/api/v1/auth/register', [
                'name' => 'Spam User',
                'nickname' => 'Spammer',
                'phone' => sprintf('+9230099900%02d', $i),
            ])->assertStatus(422);
        }

        $this->assertSame(0, User::query()->count());
        $this->assertSame(0, RateLimiter::attempts(ThrottleAuthRegisterGlobal::KEY));

        // Global must still have budget — do not clear the global key.
        config(['turnstile.secret_key' => '']);
        RateLimiter::clear($ipKey);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Real User',
            'nickname' => 'RealNick',
            'phone' => '+923001110099',
        ])->assertOk();
    }

    private function clearAuthRegisterLimiters(): void
    {
        RateLimiter::clear(md5('auth-register-ip'.'auth-register:ip:127.0.0.1'));
        RateLimiter::clear(ThrottleAuthRegisterGlobal::KEY);
    }
}
