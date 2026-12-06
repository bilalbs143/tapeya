<?php

namespace App\Utils\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class TurnstileService
{
    public function enabled(): bool
    {
        $secret = config('turnstile.secret_key');

        return is_string($secret) && $secret !== '';
    }

    /**
     * Verify a Turnstile token with Cloudflare siteverify.
     * Fail closed when enabled and the token is missing, invalid, or the call errors.
     */
    public function verify(?string $token, ?string $remoteIp = null): bool
    {
        if (! $this->enabled()) {
            return true;
        }

        if ($token === null || $token === '') {
            return false;
        }

        $secret = (string) config('turnstile.secret_key');
        $url = (string) config('turnstile.verify_url');

        try {
            $payload = [
                'secret' => $secret,
                'response' => $token,
            ];
            if ($remoteIp !== null && $remoteIp !== '') {
                $payload['remoteip'] = $remoteIp;
            }

            $response = Http::asForm()
                ->timeout(5)
                ->post($url, $payload);

            if (! $response->successful()) {
                Log::warning('Turnstile siteverify HTTP failure.', [
                    'status' => $response->status(),
                ]);

                return false;
            }

            $body = $response->json();
            $ok = is_array($body) && ($body['success'] ?? false) === true;

            if (! $ok) {
                Log::info('Turnstile siteverify rejected token.', [
                    'error_codes' => is_array($body) ? ($body['error-codes'] ?? null) : null,
                ]);
            }

            return $ok;
        } catch (Throwable $e) {
            Log::warning('Turnstile siteverify exception.', [
                'exception' => $e::class,
                'message' => $e->getMessage(),
            ]);

            return false;
        }
    }
}
