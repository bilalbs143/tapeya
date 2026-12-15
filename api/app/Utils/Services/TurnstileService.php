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
            if (! is_array($body) || ($body['success'] ?? false) !== true) {
                Log::info('Turnstile siteverify rejected token.', [
                    'error_codes' => is_array($body) ? ($body['error-codes'] ?? null) : null,
                ]);

                return false;
            }

            if (! $this->hostnameAllowed($body['hostname'] ?? null)) {
                Log::info('Turnstile siteverify hostname rejected.', [
                    'hostname' => $body['hostname'] ?? null,
                ]);

                return false;
            }

            return true;
        } catch (Throwable $e) {
            Log::warning('Turnstile siteverify exception.', [
                'exception' => $e::class,
                'message' => $e->getMessage(),
            ]);

            return false;
        }
    }

    /** siteverify `hostname` must be one of turnstile.allowed_hostnames (empty list = skip). */
    private function hostnameAllowed(mixed $hostname): bool
    {
        $allowed = array_map('strtolower', (array) config('turnstile.allowed_hostnames', []));
        if ($allowed === []) {
            return true;
        }

        return is_string($hostname) && in_array(strtolower($hostname), $allowed, true);
    }
}
