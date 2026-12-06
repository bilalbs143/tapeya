<?php

namespace App\Http\Middleware;

use App\Utils\Services\TurnstileService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Requires a valid Cloudflare Turnstile token on public auth endpoints when
 * TURNSTILE_SECRET_KEY is set. Skips entirely when the secret is empty.
 */
class VerifyTurnstileCaptcha
{
    public function __construct(
        protected TurnstileService $turnstile
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! $this->turnstile->enabled()) {
            return $next($request);
        }

        $token = $request->input('captcha_token');
        $token = is_string($token) ? $token : null;

        if (! $this->turnstile->verify($token, $request->ip())) {
            return response()->failure(
                'CAPTCHA verification failed. Please try again.',
                'VALIDATION_ERROR',
                ['captcha_token' => ['CAPTCHA verification failed. Please try again.']]
            );
        }

        return $next($request);
    }
}
