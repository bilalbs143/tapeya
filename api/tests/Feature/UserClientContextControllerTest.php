<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\User\ClientContextService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Nnjeim\World\Geolocate\GeolocateService;
use Tests\TestCase;

class UserClientContextControllerTest extends TestCase
{
    use RefreshDatabase;

    private const PUBLIC_IP = '39.40.1.2';

    private int $geoCalls = 0;

    protected function setUp(): void
    {
        parent::setUp();

        $this->partialMock(GeolocateService::class, function ($mock) {
            $mock->shouldReceive('geolocate')->andReturnUsing(function () {
                $this->geoCalls++;

                return ['country_name' => 'Pakistan', 'city_name' => 'Lahore'];
            });
        });
    }

    public function test_guest_cannot_update_client_context(): void
    {
        $this->putJson('/api/v1/client-context', ['platform' => 'web'])->assertUnauthorized();
    }

    public function test_stores_platform_and_silently_detects_region_from_ip(): void
    {
        $user = User::factory()->create(['type' => 'user']);

        $this->actingAs($user, 'api')
            ->withServerVariables(['REMOTE_ADDR' => self::PUBLIC_IP])
            ->putJson('/api/v1/client-context', ['platform' => 'ios'])
            ->assertOk();

        $user->refresh();

        $this->assertSame('ios', $user->active_platform);
        $this->assertNotNull($user->active_platform_updated_at);
        $this->assertSame('Lahore, Pakistan', $user->region);
        $this->assertNotNull($user->region_updated_at);
        $this->assertNull($user->country);
        $this->assertNull($user->city);
    }

    public function test_ignores_client_sent_region_and_spoofable_headers(): void
    {
        $user = User::factory()->create(['type' => 'user']);

        $this->actingAs($user, 'api')
            ->withServerVariables(['REMOTE_ADDR' => self::PUBLIC_IP])
            ->withHeaders(['CF-IPCountry' => 'GB', 'X-Forwarded-For' => '81.2.69.142'])
            ->putJson('/api/v1/client-context', ['platform' => 'android', 'region' => 'Karachi, Pakistan'])
            ->assertOk();

        $this->assertSame('Lahore, Pakistan', $user->fresh()->region);
    }

    public function test_private_ip_leaves_region_untouched(): void
    {
        $user = User::factory()->create(['type' => 'user', 'region' => 'Dubai, United Arab Emirates']);

        $this->actingAs($user, 'api')
            ->putJson('/api/v1/client-context', ['platform' => 'web'])
            ->assertOk();

        $user->refresh();
        $this->assertSame('web', $user->active_platform);
        $this->assertSame('Dubai, United Arab Emirates', $user->region);
        $this->assertSame(0, $this->geoCalls);
    }

    public function test_lookup_is_cached_per_ip(): void
    {
        $user = User::factory()->create(['type' => 'user']);

        foreach ([1, 2] as $_) {
            $this->actingAs($user, 'api')
                ->withServerVariables(['REMOTE_ADDR' => self::PUBLIC_IP])
                ->putJson('/api/v1/client-context', ['platform' => 'web'])
                ->assertOk();
        }

        $this->assertSame(1, $this->geoCalls);
    }

    public function test_rejects_invalid_platform(): void
    {
        $user = User::factory()->create(['type' => 'user']);

        $this->actingAs($user, 'api')
            ->putJson('/api/v1/client-context', ['platform' => 'windows'])
            ->assertUnprocessable();
    }

    public function test_active_platform_alias_still_works(): void
    {
        $user = User::factory()->create(['type' => 'user']);

        $this->actingAs($user, 'api')
            ->putJson('/api/v1/active-platform', ['platform' => 'android'])
            ->assertOk();

        $this->assertSame('android', $user->fresh()->active_platform);
    }

    public function test_format_region(): void
    {
        $this->assertSame('Lahore, Pakistan', ClientContextService::formatRegion('Lahore', 'Pakistan'));
        $this->assertSame('Pakistan', ClientContextService::formatRegion(null, 'Pakistan'));
        $this->assertSame('Pakistan', ClientContextService::formatRegion('  ', ' Pakistan '));
        $this->assertNull(ClientContextService::formatRegion('Lahore', null));
    }
}
