<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

/**
 * Global register ceiling — must run AFTER Turnstile.
 *
 * Named `throttle:*` middleware all resolve to ThrottleRequests and Laravel's
 * middleware priority can pull them before Turnstile, which would let captcha
 * failures burn the global signup budget. This dedicated class stays in route order.
 */
class ThrottleAuthRegisterGlobal
{
    public const KEY = 'auth-register:global';

    public const MAX_ATTEMPTS = 30;

    public const DECAY_SECONDS = 60;

    public function handle(Request $request, Closure $next): Response
    {
        if (RateLimiter::tooManyAttempts(self::KEY, self::MAX_ATTEMPTS)) {
            $retry = RateLimiter::availableIn(self::KEY);

            return response()->failure(
                'Too many registration attempts. Please try again shortly.',
                'TOO_MANY_REQUESTS'
            )->withHeaders([
                'Retry-After' => $retry,
                'X-RateLimit-Limit' => self::MAX_ATTEMPTS,
                'X-RateLimit-Remaining' => 0,
            ]);
        }

        RateLimiter::hit(self::KEY, self::DECAY_SECONDS);

        return $next($request);
    }
}
