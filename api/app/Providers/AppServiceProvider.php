<?php

namespace App\Providers;

use App\Channels\SmsChannel;
use App\Enums\Event\MatchKindEnum;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\Notifications\SmsSender;
use App\Support\EnsureSpatieSettingsDatabaseProperties;
use App\Support\Media\MediaCdn;
use App\Support\Media\MediaDisk;
use App\Utils\Services\OtpService;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Notifications\ChannelManager;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(SmsSender::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        MediaCdn::applyToFilesystemConfig();
        MediaDisk::configureFilesystem();
        // Backfill Spatie settings rows when new typed properties are added (e.g. Ads VOD mid-roll).
        EnsureSpatieSettingsDatabaseProperties::ensure();

        $this->configureRateLimiting();

        Route::bind('player', function (string $value): User {
            return User::query()
                ->user()
                ->whereKey($value)
                ->firstOrFail();
        });

        Route::bind('quickMatch', function (string $value): TournamentMatch {
            return TournamentMatch::query()
                ->whereKey($value)
                ->where('kind', MatchKindEnum::QUICK)
                ->firstOrFail();
        });

        Notification::resolved(function (ChannelManager $service): void {
            $service->extend('sms', function ($app) {
                return $app->make(SmsChannel::class);
            });
        });
    }

    /**
     * API / auth abuse controls. Per-IP alone is not enough against distributed
     * register floods — auth-register-global caps after Turnstile so junk tokens
     * cannot exhaust the global signup budget.
     */
    private function configureRateLimiting(): void
    {
        // api.tapeya.com is direct-to-nginx today (not CF-proxied), so $request->ip()
        // is the client. If the API is ever orange-clouded, add TrustProxies / real_ip first.
        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(120)->by($request->user()?->getAuthIdentifier() ?: $request->ip());
        });

        // Fan Awards vote: create-only, so a handful per minute is plenty for a real user. The IP cap only
        // stops floods: a stadium or a mobile carrier can put hundreds of fans on one address.
        RateLimiter::for('award-vote', function (Request $request) {
            return [
                Limit::perMinute(20)->by('award-vote:user:'.($request->user()?->getAuthIdentifier() ?: $request->ip())),
                Limit::perMinute(600)->by('award-vote:ip:'.$request->ip()),
            ];
        });

        // Per-IP before Turnstile (saves siteverify). Softened to 5 for shared NAT / CGNAT.
        RateLimiter::for('auth-register-ip', function (Request $request) {
            return Limit::perMinute(5)->by('auth-register:ip:'.$request->ip());
        });

        // Global register ceiling is ThrottleAuthRegisterGlobal (after Turnstile), not throttle:*.

        RateLimiter::for('auth-otp', function (Request $request) {
            $phone = $this->rateLimitPhone($request);

            return [
                Limit::perMinute(5)->by('auth-otp:ip:'.$request->ip()),
                Limit::perMinute(5)->by('auth-otp:phone:'.($phone !== '' ? $phone : $request->ip())),
            ];
        });

        RateLimiter::for('auth-verify', function (Request $request) {
            $phone = $this->rateLimitPhone($request);

            return [
                Limit::perMinute(5)->by('auth-verify:ip:'.$request->ip()),
                Limit::perMinute(10)->by('auth-verify:phone:'.($phone !== '' ? $phone : $request->ip())),
            ];
        });
    }

    private function rateLimitPhone(Request $request): string
    {
        $raw = $request->input('phone');

        return is_string($raw) && $raw !== '' ? OtpService::normalizePhone($raw) : '';
    }
}
