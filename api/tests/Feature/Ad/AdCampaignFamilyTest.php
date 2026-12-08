<?php

namespace Tests\Feature\Ad;

use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdCreativeStatusEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Post\PostDistributionEnum;
use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\AdCampaign;
use App\Models\AdCreative;
use App\Models\BrandPartner;
use App\Models\Post;
use App\Models\User;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class AdCampaignFamilyTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
    }

    public function test_rejects_watch_surface_on_in_feed_campaign(): void
    {
        [$admin, $partner] = $this->adminAndPartner();

        $this->actingAs($admin, 'api')
            ->postJson('/api/v1/admin/ad-campaigns', [
                'brand_partner_id' => $partner->id,
                'name' => 'Bad mix',
                'status' => AdCampaignStatusEnum::Draft->value,
                'product_family' => AdProductFamilyEnum::InFeed->value,
                'surfaces' => [AdSurfaceEnum::LiveOverlay->value],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['surfaces.0']);
    }

    public function test_creates_watch_campaign_with_vod_surfaces(): void
    {
        [$admin, $partner] = $this->adminAndPartner();

        $this->actingAs($admin, 'api')
            ->postJson('/api/v1/admin/ad-campaigns', [
                'brand_partner_id' => $partner->id,
                'name' => 'Watch VOD',
                'status' => AdCampaignStatusEnum::Draft->value,
                'product_family' => AdProductFamilyEnum::Watch->value,
                'surfaces' => [
                    AdSurfaceEnum::HighlightPreroll->value,
                    AdSurfaceEnum::EntertainmentOverlay->value,
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('data.product_family', AdProductFamilyEnum::Watch->value)
            ->assertJsonPath('data.surfaces.0', AdSurfaceEnum::HighlightPreroll->value);
    }

    public function test_rejects_max_ads_per_response_above_one(): void
    {
        [$admin, $partner] = $this->adminAndPartner();

        $this->actingAs($admin, 'api')
            ->postJson('/api/v1/admin/ad-campaigns', [
                'brand_partner_id' => $partner->id,
                'name' => 'Too many',
                'status' => AdCampaignStatusEnum::Draft->value,
                'product_family' => AdProductFamilyEnum::InFeed->value,
                'surfaces' => [AdSurfaceEnum::HomeFeed->value],
                'max_ads_per_response' => 3,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['max_ads_per_response']);
    }

    public function test_enum_endpoint_exposes_product_family_and_new_surfaces(): void
    {
        $admin = User::factory()->create(['type' => UserTypeEnum::ADMINISTRATOR]);

        $response = $this->actingAs($admin, 'api')->getJson('/api/v1/admin/enums');
        $response->assertOk();

        $families = collect($response->json('data.ad_product_family'))->pluck('value')->all();
        $surfaces = collect($response->json('data.ad_surface'))->pluck('value')->all();

        $this->assertContains(AdProductFamilyEnum::InFeed->value, $families);
        $this->assertContains(AdProductFamilyEnum::Watch->value, $families);
        $this->assertContains(AdSurfaceEnum::HighlightPreroll->value, $surfaces);
        $this->assertContains(AdSurfaceEnum::HighlightMidroll->value, $surfaces);
        $this->assertContains(AdSurfaceEnum::EntertainmentOverlay->value, $surfaces);
        $this->assertContains(AdSurfaceEnum::EntertainmentMidroll->value, $surfaces);
    }

    public function test_rejects_ad_event_when_surface_not_on_campaign(): void
    {
        $viewer = User::factory()->create();
        $brandUser = User::factory()->create(['is_official' => true]);
        $partner = BrandPartner::query()->create([
            'name' => 'Partner',
            'slug' => 'partner-'.Str::lower(Str::random(6)),
            'user_id' => $brandUser->id,
            'status' => BrandPartnerStatusEnum::Active,
        ]);

        $campaign = AdCampaign::query()->create([
            'brand_partner_id' => $partner->id,
            'name' => 'Feed only',
            'status' => AdCampaignStatusEnum::Active,
            'product_family' => AdProductFamilyEnum::InFeed,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addDay(),
            'priority' => 1,
            'surfaces' => [AdSurfaceEnum::HomeFeed->value],
            'slot_every_n' => 8,
            'max_ads_per_response' => 1,
        ]);

        $post = Post::query()->create([
            'user_id' => $brandUser->id,
            'type' => PostTypeEnum::Text,
            'body' => 'ad',
            'status' => PostStatusEnum::Ready,
            'distribution' => PostDistributionEnum::SponsoredOnly,
            'published_at' => now(),
        ]);

        $creative = AdCreative::query()->create([
            'campaign_id' => $campaign->id,
            'post_id' => $post->id,
            'name' => 'Card',
            'cta_label' => 'Learn more',
            'cta_url' => 'https://example.com',
            'status' => AdCreativeStatusEnum::Approved,
            'weight' => 1,
        ]);

        $this->actingAs($viewer, 'api')
            ->postJson('/api/v1/ads/events', [
                'events' => [[
                    'client_event_id' => (string) Str::uuid(),
                    'type' => 'impression',
                    'creative_id' => $creative->id,
                    'campaign_id' => $campaign->id,
                    'surface' => AdSurfaceEnum::HighlightPreroll->value,
                    'platform' => 'ios',
                    'occurred_at' => now()->toIso8601String(),
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('data.accepted', 0)
            ->assertJsonPath('data.rejected', 1);
    }

    /**
     * @return array{0: User, 1: BrandPartner}
     */
    private function adminAndPartner(): array
    {
        $admin = User::factory()->create(['type' => UserTypeEnum::ADMINISTRATOR]);
        $brandUser = User::factory()->create(['is_official' => true]);
        $partner = BrandPartner::query()->create([
            'name' => 'Partner',
            'slug' => 'partner-'.Str::lower(Str::random(6)),
            'user_id' => $brandUser->id,
            'status' => BrandPartnerStatusEnum::Active,
        ]);

        return [$admin, $partner];
    }
}
