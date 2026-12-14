<?php

namespace Tests\Feature;

use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\User;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Nnjeim\World\Geolocate\GeolocateService;
use Tests\TestCase;

class VerifyOtpClientContextTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        config(['app.debug' => true]);
    }

    public function test_verify_otp_stores_platform_and_region_from_request(): void
    {
        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::VERIFICATION_PENDING,
            'phone' => '+923001112233',
        ]);

        $otp = $this->postJson('/api/v1/auth/request-otp', [
            'phone' => $user->phone,
        ])->assertOk()->json('data.otp');
        $this->assertNotEmpty($otp);

        $this->partialMock(GeolocateService::class, function ($mock) {
            $mock->shouldReceive('geolocate')->andReturn(['country_name' => 'Pakistan', 'city_name' => 'Karachi']);
        });

        $this->withServerVariables(['REMOTE_ADDR' => '39.40.1.2'])
            ->postJson('/api/v1/auth/verify-otp', [
                'phone' => $user->phone,
                'code' => $otp,
                'platform' => 'ios',
            ])
            ->assertOk()
            ->assertJsonPath('data.user.phone', $user->phone);

        $user->refresh();

        $this->assertSame('ios', $user->active_platform);
        $this->assertNotNull($user->active_platform_updated_at);
        $this->assertSame('Karachi, Pakistan', $user->region);
        $this->assertNotNull($user->region_updated_at);
        $this->assertNull($user->country);
        $this->assertNull($user->city);
    }

    public function test_verify_otp_rejects_invalid_platform(): void
    {
        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
            'phone' => '+923001112255',
        ]);

        $otp = $this->postJson('/api/v1/auth/request-otp', [
            'phone' => $user->phone,
        ])->assertOk()->json('data.otp');
        $this->assertNotEmpty($otp);

        $this->postJson('/api/v1/auth/verify-otp', [
            'phone' => $user->phone,
            'code' => $otp,
            'platform' => 'windows',
        ])->assertUnprocessable();
    }
}
