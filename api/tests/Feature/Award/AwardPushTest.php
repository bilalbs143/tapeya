<?php

namespace Tests\Feature\Award;

use App\Enums\Award\AwardShowStatusEnum;
use App\Jobs\SendPushNotificationJob;
use App\Models\AwardShow;
use App\Models\PushNotificationLog;
use App\Models\PushNotificationTemplate;
use App\Services\Award\AwardPushNotifier;
use App\Services\Award\AwardShowStateMachine;
use App\Services\Push\PushNotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use Tests\TestCase;

class AwardPushTest extends TestCase
{
    use BuildsAwardShows;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake([SendPushNotificationJob::class]);
    }

    private function move(AwardShow $show, AwardShowStatusEnum $to, array $winners = []): void
    {
        app(AwardShowStateMachine::class)->transition($show, $to, $winners);
    }

    public function test_voting_open_and_results_push_to_everyone_with_deep_link(): void
    {
        [$show, $category, $a] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);

        $this->move($show, AwardShowStatusEnum::VOTING_OPEN);
        $this->move($show, AwardShowStatusEnum::VOTING_CLOSED);
        $this->move($show, AwardShowStatusEnum::ANNOUNCED, [$category->id => [$a->id]]);

        $logs = PushNotificationLog::query()->orderBy('id')->get();
        $this->assertSame(['award_voting_open', 'award_results_announced'], $logs->pluck('template_key')->all());
        $this->assertNull($logs[0]->target_user_id);
        $this->assertSame('/awards/'.$show->slug, $logs[0]->data['deep_link']);
        $this->assertStringContainsString($show->name, $logs[0]->title);
    }

    public function test_ceremony_show_skips_results_push_and_inactive_template_skips_push(): void
    {
        [$show, $category, $a] = $this->votingShow(AwardShowStatusEnum::VOTING_CLOSED);
        $show->update(['ceremony_enabled' => true]);
        $this->move($show, AwardShowStatusEnum::ANNOUNCED, [$category->id => [$a->id]]);
        $this->assertSame(0, PushNotificationLog::count());

        PushNotificationTemplate::query()->where('key', 'award_voting_open')->update(['is_active' => false]);
        [$other] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $this->move($other, AwardShowStatusEnum::VOTING_OPEN);
        $this->assertSame(0, PushNotificationLog::count());
    }

    public function test_opening_early_pushes_once_when_the_window_starts(): void
    {
        [$show] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $show->update(['voting_opens_at' => now()->addHour()]);

        $this->move($show, AwardShowStatusEnum::VOTING_OPEN);
        $this->artisan('awards:notify-voting-open')->assertSuccessful();
        $this->assertSame(0, PushNotificationLog::count());

        $this->travel(61)->minutes();
        $this->artisan('awards:notify-voting-open')->assertSuccessful();
        $this->artisan('awards:notify-voting-open')->assertSuccessful();
        $this->assertSame(['award_voting_open'], PushNotificationLog::query()->pluck('template_key')->all());
    }

    public function test_a_failed_push_is_thrown_and_can_be_sent_again(): void
    {
        [$show] = $this->votingShow();
        $this->mock(PushNotificationService::class)
            ->shouldReceive('dispatch')->once()->andThrow(new RuntimeException('Redis is down'));

        try {
            app(AwardPushNotifier::class)->votingOpen($show);
            $this->fail('The failure was swallowed.');
        } catch (RuntimeException $e) {
            $this->assertSame('Redis is down', $e->getMessage());
        }
        $this->assertNull($show->refresh()->voting_notified_at);
    }
}
