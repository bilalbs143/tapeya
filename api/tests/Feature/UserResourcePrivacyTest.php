<?php

namespace Tests\Feature;

use App\Enums\User\UserTypeEnum;
use App\Http\Resources\User\UserResource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Tests\TestCase;

class UserResourcePrivacyTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_user_resource_hides_private_fields(): void
    {
        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'email' => 'hidden@example.com',
            'phone' => '+923001112233',
            'region' => 'Karachi, Pakistan',
        ]);

        $payload = (new UserResource($user))->toArray(Request::create('/'));

        $this->assertArrayNotHasKey('email', $payload);
        $this->assertArrayNotHasKey('phone', $payload);
        $this->assertArrayNotHasKey('region', $payload);
    }

    public function test_self_user_resource_includes_private_fields(): void
    {
        $user = User::factory()->create([
            'type' => UserTypeEnum::USER,
            'email' => 'me@example.com',
            'phone' => '+923001112244',
            'region' => 'Lahore, Pakistan',
        ]);

        $payload = UserResource::self($user)->toArray(Request::create('/'));

        $this->assertSame('me@example.com', $payload['email']);
        $this->assertSame('+923001112244', $payload['phone']);
        // Region is backoffice-only — the app never reads it.
        $this->assertArrayNotHasKey('region', $payload);
    }
}
