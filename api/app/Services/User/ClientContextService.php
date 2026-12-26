<?php

namespace App\Services\User;

use App\Enums\User\ActivePlatformEnum;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\Rule;
use Nnjeim\World\Geolocate\GeolocateService;
use Throwable;

/**
 * Client context synced on OTP verify and PUT /client-context.
 * - platform: sent by the client.
 * - region: never sent by the client — detected from the request IP after the
 *   response is flushed, stored as one "City, Country" string.
 */
class ClientContextService
{
    private const REGION_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;

    public function __construct(
        protected GeolocateService $geolocate
    ) {}

    /**
     * @return array<string, list<mixed>>
     */
    public static function rules(): array
    {
        return [
            'platform' => ['sometimes', 'nullable', 'string', Rule::in(ActivePlatformEnum::storedValues())],
        ];
    }

    /**
     * Client-sent keys → model attributes. No DB write.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public static function updatesFor(array $data): array
    {
        $platform = $data['platform'] ?? null;
        if (! is_string($platform) || $platform === '') {
            return [];
        }

        return [
            'active_platform' => $platform,
            'active_platform_updated_at' => now(),
        ];
    }

    /**
     * @param  array<string, mixed>  $data  Validated subset of {@see rules()} keys.
     */
    public function apply(User $user, array $data, Request $request): void
    {
        $updates = self::updatesFor($data);
        if ($updates !== []) {
            // A platform sync is app activity: bump last_active_at even inside TouchLastActive's throttle window.
            $user->update([...$updates, 'last_active_at' => now()]);
        }

        $this->detectRegionAfterResponse($user, $request);
    }

    /**
     * Geolocates after the response so a slow lookup never delays login.
     * Uses $request->ip() only — api.tapeya.com is direct-to-nginx, so forwarded
     * / CDN country headers are client-controlled and not trusted.
     */
    public function detectRegionAfterResponse(User $user, Request $request): void
    {
        $ip = $request->ip();
        if (! is_string($ip) || $ip === '') {
            return;
        }

        $userId = (int) $user->getKey();

        app()->terminating(function () use ($userId, $ip) {
            $region = $this->regionForIp($ip);
            if ($region === null) {
                return;
            }

            User::query()->whereKey($userId)->update([
                'region' => $region,
                'region_updated_at' => now(),
            ]);
        });
    }

    /** "City, Country", or "Country" when the city is unknown. Cached per IP. */
    public function regionForIp(string $ip): ?string
    {
        if (! $this->geolocate->isValidIp($ip) || $this->geolocate->isPrivateIp($ip)) {
            return null;
        }

        $cached = Cache::get($this->cacheKey($ip));
        if (is_string($cached)) {
            return $cached !== '' ? $cached : null;
        }

        try {
            $geo = $this->geolocate->geolocate($ip);
            $region = self::formatRegion($geo['city_name'] ?? null, $geo['country_name'] ?? null);
        } catch (Throwable) {
            $region = null;
        }

        // Cache misses too ('') so a failing lookup is not retried on every request.
        Cache::put($this->cacheKey($ip), $region ?? '', self::REGION_CACHE_TTL_SECONDS);

        return $region;
    }

    public static function formatRegion(mixed $city, mixed $country): ?string
    {
        $country = is_string($country) ? trim($country) : '';
        if ($country === '') {
            return null;
        }

        $city = is_string($city) ? trim($city) : '';
        $region = $city !== '' ? "{$city}, {$country}" : $country;

        return mb_substr($region, 0, 150);
    }

    private function cacheKey(string $ip): string
    {
        return 'client-context:region:'.sha1($ip);
    }
}
