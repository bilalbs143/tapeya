<?php

namespace Tests\Feature\Auth;

use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Http\Middleware\ThrottleAuthRegisterGlobal;
use App\Models\User;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class TurnstileCaptchaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        config([
            'app.debug' => true,
            // Hostname checks covered separately; keep default auth tests focused on token success.
            'turnstile.allowed_hostnames' => [],
        ]);
        // Named throttle keys are md5(limiterName + Limit::by key) — see ThrottleRequests.
        RateLimiter::clear(md5('auth-register-ip'.'auth-register:ip:127.0.0.1'));
        RateLimiter::clear(ThrottleAuthRegisterGlobal::KEY);
        RateLimiter::clear(md5('auth-otp'.'auth-otp:ip:127.0.0.1'));
        RateLimiter::clear(md5('auth-otp'.'auth-otp:phone:+923001110005'));
        RateLimiter::clear(md5('auth-otp'.'auth-otp:phone:+923001110006'));
    }

    public function test_register_works_without_token_when_turnstile_disabled(): void
    {
        config(['turnstile.secret_key' => '']);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Test User',
            'nickname' => 'Tester',
            'phone' => '+923001110001',
        ])->assertOk();

        $this->assertTrue(
            User::query()->where('phone', '+923001110001')->exists()
        );
    }

    public function test_register_rejects_missing_token_when_turnstile_enabled(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        Http::fake();

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Spam User',
            'nickname' => 'Spammer',
            'phone' => '+923001110002',
        ])
            ->assertStatus(422)
            ->assertJsonPath('type', 'VALIDATION_ERROR');

        $this->assertFalse(
            User::query()->where('phone', '+923001110002')->exists()
        );

        Http::assertNothingSent();
    }

    public function test_register_rejects_bad_token_when_turnstile_enabled(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        Http::fake([
            'challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response([
                'success' => false,
                'error-codes' => ['invalid-input-response'],
            ], 200),
        ]);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Spam User',
            'nickname' => 'Spammer',
            'phone' => '+923001110003',
            'captcha_token' => 'bad-token',
        ])
            ->assertStatus(422)
            ->assertJsonPath('type', 'VALIDATION_ERROR');

        $this->assertFalse(
            User::query()->where('phone', '+923001110003')->exists()
        );
    }

    public function test_register_rejects_when_siteverify_returns_http_error(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        Http::fake([
            'challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response('upstream error', 500),
        ]);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Spam User',
            'nickname' => 'Spammer',
            'phone' => '+923001110007',
            'captcha_token' => 'any-token',
        ])
            ->assertStatus(422)
            ->assertJsonPath('type', 'VALIDATION_ERROR');

        $this->assertFalse(
            User::query()->where('phone', '+923001110007')->exists()
        );
    }

    public function test_register_rejects_when_siteverify_throws(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        Http::fake(function () {
            throw new \RuntimeException('connection refused');
        });

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Spam User',
            'nickname' => 'Spammer',
            'phone' => '+923001110008',
            'captcha_token' => 'any-token',
        ])
            ->assertStatus(422)
            ->assertJsonPath('type', 'VALIDATION_ERROR');

        $this->assertFalse(
            User::query()->where('phone', '+923001110008')->exists()
        );
    }

    public function test_register_succeeds_with_valid_token_when_turnstile_enabled(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        Http::fake([
            'challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response([
                'success' => true,
                'hostname' => 'localhost',
            ], 200),
        ]);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Real User',
            'nickname' => 'RealNick',
            'phone' => '+923001110004',
            'captcha_token' => 'good-token',
        ])->assertOk();

        $this->assertTrue(
            User::query()->where('phone', '+923001110004')->exists()
        );

        Http::assertSent(function ($request) {
            return str_contains($request->url(), 'siteverify')
                && $request['secret'] === 'test-secret'
                && $request['response'] === 'good-token';
        });
    }

    public function test_request_otp_rejects_missing_token_when_turnstile_enabled(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
            'phone' => '+923001110005',
        ]);

        Http::fake();

        $this->postJson('/api/v1/auth/request-otp', [
            'phone' => $user->phone,
        ])
            ->assertStatus(422)
            ->assertJsonPath('type', 'VALIDATION_ERROR');

        Http::assertNothingSent();
    }

    public function test_request_otp_succeeds_with_valid_token_when_turnstile_enabled(): void
    {
        config(['turnstile.secret_key' => 'test-secret']);

        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
            'phone' => '+923001110006',
        ]);

        Http::fake([
            'challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response([
                'success' => true,
                'hostname' => 'localhost',
            ], 200),
        ]);

        $this->postJson('/api/v1/auth/request-otp', [
            'phone' => $user->phone,
            'captcha_token' => 'good-token',
        ])->assertOk();
    }

    public function test_turnstile_rejects_disallowed_hostname(): void
    {
        config([
            'turnstile.secret_key' => 'test-secret',
            'turnstile.allowed_hostnames' => ['tapeya.com'],
        ]);

        Http::fake([
            'challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response([
                'success' => true,
                'hostname' => 'evil.example',
            ], 200),
        ]);

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Evil User',
            'nickname' => 'EvilNick',
            'phone' => '+923001110010',
            'captcha_token' => 'good-token',
        ])
            ->assertStatus(422)
            ->assertJsonPath('type', 'VALIDATION_ERROR');

        $this->assertFalse(
            User::query()->where('phone', '+923001110010')->exists()
        );
    }

    public function test_request_otp_is_throttled_per_phone(): void
    {
        config(['turnstile.secret_key' => '']);

        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
            'phone' => '+923001110009',
        ]);

        RateLimiter::clear(md5('auth-otp'.'auth-otp:ip:127.0.0.1'));
        RateLimiter::clear(md5('auth-otp'.'auth-otp:phone:+923001110009'));

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/request-otp', [
                'phone' => $user->phone,
            ])->assertSuccessful();
        }

        $this->postJson('/api/v1/auth/request-otp', [
            'phone' => $user->phone,
        ])->assertStatus(429);
    }
}
