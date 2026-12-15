<?php

namespace Tests\Unit;

use App\Models\User;
use App\Services\Notifications\SmsSender;
use App\Settings\OtpSettings;
use App\Settings\SmsSettings;
use App\Utils\Services\OtpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Mockery;
use Mockery\MockInterface;
use Tests\TestCase;

class OtpServiceTest extends TestCase
{
    use RefreshDatabase;

    private const TEST_PHONE = '+923000000001';

    protected function setUp(): void
    {
        parent::setUp();

        config(['otp.ttl_minutes' => 5, 'otp.max_attempts' => 5, 'app.debug' => true]);
    }

    private function service(?SmsSender $sms = null, string $driver = 'log'): OtpService
    {
        $otpSettings = Mockery::mock(OtpSettings::class)->makePartial();
        $otpSettings->testPhoneNumbers = [self::TEST_PHONE];

        $smsSettings = Mockery::mock(SmsSettings::class)->makePartial();
        $smsSettings->driver = $driver;
        $smsSettings->otpMessage = 'Code :code';

        return new OtpService($sms ?? Mockery::mock(SmsSender::class), $otpSettings, $smsSettings);
    }

    public function test_generate_code_is_four_digits(): void
    {
        $otp = $this->service();

        for ($i = 0; $i < 50; $i++) {
            $this->assertMatchesRegularExpression('/^\d{4}$/', $otp->generateCode());
        }
    }

    public function test_code_is_single_use(): void
    {
        $otp = $this->service();
        $otp->store('+923001112233', '0420');

        $this->assertTrue($otp->verify('+923001112233', '0420'));
        $this->assertFalse($otp->verify('+923001112233', '0420'));
    }

    public function test_code_expires_after_ttl(): void
    {
        $otp = $this->service();
        $otp->store('+923001112266', '4321');

        $this->travel(6)->minutes();

        $this->assertFalse($otp->verify('+923001112266', '4321'));
    }

    public function test_wrong_guesses_invalidate_code_after_max_attempts(): void
    {
        $otp = $this->service();
        $otp->store('+923001112244', '1234');

        for ($i = 0; $i < 4; $i++) {
            $this->assertFalse($otp->verify('+923001112244', '0000'));
        }
        $this->assertTrue(Cache::has(OtpService::CACHE_PREFIX.'+923001112244'));

        $this->assertFalse($otp->verify('+923001112244', '0000'));
        $this->assertFalse($otp->verify('+923001112244', '1234'));
    }

    public function test_new_code_resets_attempts(): void
    {
        $otp = $this->service();
        $otp->store('+923001112277', '1111');
        for ($i = 0; $i < 4; $i++) {
            $otp->verify('+923001112277', '0000');
        }

        $otp->store('+923001112277', '2222');
        $otp->verify('+923001112277', '0000');

        $this->assertTrue($otp->verify('+923001112277', '2222'));
    }

    public function test_real_number_not_exposed_without_debug_or_log_driver(): void
    {
        config(['app.debug' => false]);
        $otp = $this->service(driver: 'veevotech');
        $otp->store('+923001112255', '9999');

        $this->assertFalse($otp->shouldExposeOtpInResponse('+923001112255'));
        $this->assertNull($otp->getCurrentOtp('+923001112255'));
    }

    public function test_test_phone_exposes_otp_without_sms(): void
    {
        config(['app.debug' => false]);
        $sms = Mockery::mock(SmsSender::class, fn (MockInterface $m) => $m->shouldNotReceive('send'));
        $otp = $this->service($sms, 'veevotech');
        $user = User::factory()->create(['phone' => self::TEST_PHONE, 'type' => 'user']);

        $otp->sendToUser($user);

        $this->assertNotNull($otp->getCurrentOtp(self::TEST_PHONE));
    }

    public function test_real_sms_when_not_exposed(): void
    {
        config(['app.debug' => false]);
        $sms = Mockery::mock(SmsSender::class, fn (MockInterface $m) => $m->shouldReceive('send')->once());
        $otp = $this->service($sms, 'veevotech');
        $user = User::factory()->create(['phone' => '+923009998866', 'type' => 'user']);

        $otp->sendToUser($user);

        $this->assertNull($otp->getCurrentOtp($user->phone));
    }

    public function test_debug_skips_sms_and_exposes_otp(): void
    {
        $sms = Mockery::mock(SmsSender::class, fn (MockInterface $m) => $m->shouldNotReceive('send'));
        $otp = $this->service($sms, 'veevotech');
        $user = User::factory()->create(['phone' => '+923009998877', 'type' => 'user']);

        $otp->sendToUser($user);

        $this->assertNotNull($otp->getCurrentOtp($user->phone));
    }
}
