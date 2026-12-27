<?php

namespace Tests\Feature;

use App\Providers\MacroServiceProvider;
use Illuminate\Routing\ResponseFactory;
use Tests\TestCase;

class ApiErrorResponseTest extends TestCase
{
    public function test_error_responses_are_ready_before_any_provider_boots(): void
    {
        ResponseFactory::flushMacros();

        (new MacroServiceProvider($this->app))->register();

        $this->assertTrue(ResponseFactory::hasMacro('failure'));
        $this->assertSame(500, response()->failure('Server error.', 'SERVER_ERROR')->getStatusCode());
    }

    public function test_a_guest_gets_401_with_or_without_the_json_header(): void
    {
        $this->post('/api/v1/device-tokens')->assertUnauthorized()->assertJsonPath('type', 'UNAUTHORIZED');
        $this->postJson('/api/v1/device-tokens')->assertUnauthorized()->assertJsonPath('type', 'UNAUTHORIZED');
    }
}
