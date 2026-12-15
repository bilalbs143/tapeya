<?php

namespace App\Utils\Services;

use App\Exceptions\OtpSmsDeliveryException;
use App\Models\User;
use App\Services\Notifications\SmsSender;
use App\Settings\OtpSettings;
use App\Settings\SmsSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Throwable;

class OtpService
{
    public const CACHE_PREFIX = 'otp:';

    public const ATTEMPTS_PREFIX = 'otp:attempts:';

    public function __construct(
        protected SmsSender $smsSender,
        protected OtpSettings $otpSettings,
        protected SmsSettings $smsSettings,
    ) {}

    /**
     * Generate + store the OTP, then SMS it — unless the code is returned in JSON instead
     * (test_otp_phones, APP_DEBUG, or SMS driver `log`).
     */
    public function sendToUser(User $user): void
    {
        $code = $this->generateCode();
        $this->store($user->phone, $code);

        if ($this->shouldExposeOtpInResponse($user->phone)) {
            return;
        }

        $template = (string) ($this->smsSettings->otpMessage ?? '');
        $message = str_replace(':code', $code, $template);

        try {
            $this->smsSender->send($user->phone, $message);
        } catch (Throwable $e) {
            Log::error('OTP SMS delivery failed.', [
                'user_id' => $user->id,
                'phone' => self::normalizePhone($user->phone),
                'exception' => $e::class,
                'message' => $e->getMessage(),
            ]);

            throw new OtpSmsDeliveryException(previous: $e);
        }
    }

    /**
     * Uniform 4-digit numeric OTP (0000–9999). Readable patterns are avoided so
     * the guess space stays ~10k, not a few hundred.
     */
    public function generateCode(): string
    {
        return sprintf('%04d', random_int(0, 9999));
    }

    public function store(string $phone, string $code): void
    {
        $key = self::normalizePhone($phone);
        Cache::put(self::CACHE_PREFIX.$key, $code, now()->addMinutes(self::ttlMinutes()));
        Cache::forget(self::ATTEMPTS_PREFIX.$key);
    }

    public function verify(string $phone, string $code): bool
    {
        $key = self::normalizePhone($phone);
        $stored = Cache::get(self::CACHE_PREFIX.$key);

        if (! is_string($stored) || $stored === '') {
            return false;
        }

        if (! hash_equals($stored, $code)) {
            $this->registerFailedAttempt($key);

            return false;
        }

        Cache::forget(self::CACHE_PREFIX.$key);
        Cache::forget(self::ATTEMPTS_PREFIX.$key);

        return true;
    }

    /**
     * Whether the OTP is returned in JSON (and no SMS is sent).
     * test_otp_phones, APP_DEBUG, or SMS driver `log`.
     */
    public function shouldExposeOtpInResponse(string $phone): bool
    {
        return $this->isTestOtpPhone($phone) || (bool) config('app.debug') || $this->isSmsDriverLog();
    }

    /**
     * True when the SMS driver is `log`.
     */
    public function isSmsDriverLog(): bool
    {
        return ($this->smsSettings->driver ?? 'log') === 'log';
    }

    /**
     * Whether this phone is listed in the test_otp_phones setting (OTP returned in JSON only, no real SMS).
     */
    public function isTestOtpPhone(string $phone): bool
    {
        $normalized = self::normalizePhone($phone);
        foreach ($this->otpSettings->testPhoneNumbers as $raw) {
            if ($raw === '') {
                continue;
            }
            if (self::normalizePhone($raw) === $normalized) {
                return true;
            }
        }

        return false;
    }

    /**
     * Return current OTP when exposure is allowed (debug, test phone, or SMS driver `log`).
     */
    public function getCurrentOtp(string $phone): ?string
    {
        if (! $this->shouldExposeOtpInResponse($phone)) {
            return null;
        }

        $stored = Cache::get(self::CACHE_PREFIX.self::normalizePhone($phone));

        return is_string($stored) ? $stored : null;
    }

    /**
     * Canonical form for OTP cache keys and comparisons. Clients send E.164; only whitespace is trimmed.
     */
    public static function normalizePhone(string $phone): string
    {
        return trim($phone);
    }

    /** Atomic counter; the code is discarded once max_attempts wrong guesses are reached. */
    private function registerFailedAttempt(string $normalizedPhone): void
    {
        $attemptsKey = self::ATTEMPTS_PREFIX.$normalizedPhone;
        Cache::add($attemptsKey, 0, now()->addMinutes(self::ttlMinutes()));
        $attempts = (int) Cache::increment($attemptsKey);

        if ($attempts >= max(1, (int) config('otp.max_attempts', 5))) {
            Cache::forget(self::CACHE_PREFIX.$normalizedPhone);
            Cache::forget($attemptsKey);
        }
    }

    private static function ttlMinutes(): int
    {
        return max(1, (int) config('otp.ttl_minutes', 1));
    }
}
