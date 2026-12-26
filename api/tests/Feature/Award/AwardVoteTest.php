<?php

namespace Tests\Feature\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Enums\User\UserStatusEnum;
use App\Models\AwardShow;
use App\Models\AwardVote;
use App\Services\Award\AwardVoteRejected;
use App\Services\Award\AwardVoteService;
use App\Settings\OtpSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class AwardVoteTest extends TestCase
{
    use BuildsAwardShows;
    use RefreshDatabase;

    private function voteUrl($show, $category): string
    {
        return "/api/v1/awards/{$show->slug}/categories/{$category->id}/vote";
    }

    public function test_eligible_fan_votes_once_from_the_app(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $fan = $this->fan();

        $this->actingAs($fan, 'api')
            ->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertCreated()
            ->assertJsonPath('data.nominee_id', $a->id);

        $vote = AwardVote::query()->sole();
        $this->assertSame($fan->id, $vote->user_id);
        $this->assertSame(1, $vote->weight);
        $this->assertSame('android', $vote->platform);
        $this->assertSame(64, strlen($vote->device_key));
        $this->assertNotSame('device-1', $vote->device_key);
    }

    public function test_second_vote_by_same_user_is_409_and_returns_existing_vote(): void
    {
        [$show, $category, $a, $b] = $this->votingShow();
        $fan = $this->fan();

        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])->assertCreated();

        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders('device-2'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $b->id])
            ->assertStatus(409)
            ->assertJsonPath('type', 'AWARD_VOTE_USER_EXISTS')
            ->assertJsonPath('data.nominee_id', $a->id);

        $this->assertSame(1, AwardVote::count());
    }

    public function test_same_device_cannot_vote_twice_in_a_category(): void
    {
        [$show, $category, $a] = $this->votingShow();

        $this->actingAs($this->fan(), 'api')->withHeaders($this->appHeaders('shared'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])->assertCreated();

        $this->actingAs($this->fan(), 'api')->withHeaders($this->appHeaders('shared'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(409)
            ->assertJsonPath('type', 'AWARD_VOTE_DEVICE_EXISTS');
    }

    public function test_same_device_may_vote_in_another_category(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $other = $this->makeCategory($show);
        $c = $this->nominate($other);
        $fan = $this->fan();

        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])->assertCreated();
        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $other), ['nominee_id' => $c->id])->assertCreated();
    }

    public function test_web_and_missing_device_id_are_rejected(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $fan = $this->fan();

        $this->actingAs($fan, 'api')->withHeaders(['X-Platform' => 'web', 'X-Device-Id' => 'x'])
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('reason', 'app_required');

        $this->flushHeaders();
        $this->actingAs($fan, 'api')->withHeaders(['X-Platform' => 'ios'])
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('type', 'AWARD_VOTE_NOT_ALLOWED')
            ->assertJsonPath('reason', 'device_id_required');
    }

    public function test_production_accepts_votes_from_the_apps_only(): void
    {
        config(['awards.vote_platforms' => ['ios', 'android', 'web'], 'awards.allow_test_accounts' => true]);
        [$show] = $this->votingShow();
        $votes = app(AwardVoteService::class);
        $fan = $this->fan();
        $this->assertNull($votes->ineligibilityReason($show, $fan, 'web'));

        $this->inProduction();
        $this->assertSame('app_required', $votes->ineligibilityReason($show, $fan, 'web'));
        $this->assertNull($votes->ineligibilityReason($show, $fan, 'ios'));
    }

    public function test_vote_is_rejected_when_voting_closed_after_the_request_loaded_the_show(): void
    {
        [$show, $category, $a] = $this->votingShow();
        // Another request closes voting; this one still holds the open show.
        AwardShow::query()->whereKey($show->id)->update(['status' => AwardShowStatusEnum::VOTING_CLOSED]);

        try {
            app(AwardVoteService::class)->cast($show, $category, $a->id, $this->fan(), 'ios', 'device-1');
            $this->fail('A late vote was accepted.');
        } catch (AwardVoteRejected $e) {
            $this->assertSame('voting_closed', $e->reason);
        }
        $this->assertSame(0, AwardVote::count());
    }

    public function test_a_forwarded_ip_header_is_not_trusted(): void
    {
        // api.tapeya.com is not proxied, so anyone could send this header to dodge the per-IP limits.
        Route::middleware('api')->get('/_test/ip', fn (Request $request) => $request->ip());

        foreach (['198.51.100.4', '104.28.0.10'] as $peer) {
            $this->call('GET', '/_test/ip', server: ['REMOTE_ADDR' => $peer, 'HTTP_X_FORWARDED_FOR' => '203.0.113.7'])
                ->assertSee($peer);
        }
    }

    public function test_voting_outside_status_or_window_is_rejected(): void
    {
        [$show, $category, $a] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $fan = $this->fan();

        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('reason', 'voting_closed');

        $show->update(['status' => AwardShowStatusEnum::VOTING_OPEN, 'voting_closes_at' => now()->subMinute()]);
        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('reason', 'voting_closed');

        $show->update(['voting_opens_at' => now()->addHour(), 'voting_closes_at' => now()->addDay()]);
        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('reason', 'voting_closed');
    }

    public function test_ineligible_accounts_and_curated_categories_cannot_vote(): void
    {
        [$show, $category, $a] = $this->votingShow();

        $blocked = $this->fan(['status' => UserStatusEnum::BLOCKED]);
        $this->actingAs($blocked, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('reason', 'account_inactive');

        $settings = app(OtpSettings::class);
        $settings->testPhoneNumbers = ['+923001234567'];
        $settings->save();
        $tester = $this->fan(['phone' => '+923001234567']);
        $this->actingAs($tester, 'api')->withHeaders($this->appHeaders('t'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertStatus(422)->assertJsonPath('reason', 'account_not_eligible');

        $curated = $this->makeCategory($show, AwardDecisionModeEnum::CURATED);
        $n = $this->nominate($curated);
        $this->actingAs($this->fan(), 'api')->withHeaders($this->appHeaders('c'))
            ->postJson($this->voteUrl($show, $curated), ['nominee_id' => $n->id])
            ->assertStatus(422)->assertJsonPath('reason', 'not_fan_vote');
    }

    public function test_opted_out_or_foreign_nominee_is_rejected_and_self_vote_allowed(): void
    {
        [$show, $category, $a, $b] = $this->votingShow();
        $b->update(['opted_out_at' => now()]);
        $otherShow = $this->votingShow();

        $this->actingAs($this->fan(), 'api')->withHeaders($this->appHeaders('1'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $b->id])
            ->assertStatus(422)->assertJsonPath('reason', 'nominee_unavailable');

        $this->actingAs($this->fan(), 'api')->withHeaders($this->appHeaders('2'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $otherShow[2]->id])
            ->assertStatus(422)->assertJsonPath('reason', 'nominee_unavailable');

        // Self-voting is allowed.
        $this->actingAs($a->user, 'api')->withHeaders($this->appHeaders('3'))
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])
            ->assertCreated();
    }

    public function test_me_endpoint_reports_eligibility_and_votes(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $fan = $this->fan();

        $this->actingAs($fan, 'api')->withHeaders(['X-Platform' => 'web'])
            ->getJson("/api/v1/awards/{$show->slug}/me")
            ->assertOk()
            ->assertJsonPath('data.can_vote', false)
            ->assertJsonPath('data.reason', 'app_required');

        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])->assertCreated();

        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->getJson("/api/v1/awards/{$show->slug}/me")
            ->assertOk()
            ->assertJsonPath('data.can_vote', true)
            ->assertJsonPath("data.votes.{$category->id}", $a->id);
    }

    public function test_votes_survive_account_deletion(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $fan = $this->fan();
        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson($this->voteUrl($show, $category), ['nominee_id' => $a->id])->assertCreated();

        $fan->forceDelete();

        $vote = AwardVote::query()->sole();
        $this->assertNull($vote->user_id);
        $this->assertSame($a->id, $vote->nominee_id);
    }
}
