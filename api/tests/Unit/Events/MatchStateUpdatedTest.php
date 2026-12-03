<?php

namespace Tests\Unit\Events;

use App\Events\Scoring\MatchStateUpdated;
use Tests\TestCase;

class MatchStateUpdatedTest extends TestCase
{
    public function test_an_unreachable_socket_server_does_not_fail_the_write(): void
    {
        config([
            'broadcasting.default' => 'pusher',
            'broadcasting.connections.pusher' => [
                'driver' => 'pusher',
                'key' => 'test-key',
                'secret' => 'test-secret',
                'app_id' => '1',
                'options' => ['host' => '127.0.0.1', 'port' => 1, 'scheme' => 'http', 'useTLS' => false],
                'client_options' => ['timeout' => 1, 'connect_timeout' => 1],
            ],
        ]);

        // Throws BroadcastException without the guard.
        MatchStateUpdated::dispatch(1, ['status' => 'toss_done']);

        $this->addToAssertionCount(1);
    }
}
