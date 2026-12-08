<?php

namespace Tests\Unit\Services\Ad;

use App\Enums\Ad\AdCampaignObjectiveEnum;
use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdCreativeStatusEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Post\PostDistributionEnum;
use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\AdCampaign;
use App\Models\AdCreative;
use App\Models\BrandPartner;
use App\Models\Post;
use App\Models\User;
use App\Services\Ad\AdEligibilityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class AdEligibilityWeightedPickTest extends TestCase
{
    use RefreshDatabase;

    public function test_higher_priority_campaign_wins_over_weight(): void
    {
        $low = $this->makeCreative(priority: 1, weight: 100);
        $high = $this->makeCreative(priority: 50, weight: 1);

        $picked = app(AdEligibilityService::class)->pickWeightedAmongTopPriority(
            collect([$low, $high]),
            deterministicRoll: 1,
        );

        $this->assertSame($high->id, $picked?->id);
    }

    public function test_weight_band_uses_deterministic_roll(): void
    {
        $a = $this->makeCreative(priority: 10, weight: 1, name: 'A');
        $b = $this->makeCreative(priority: 10, weight: 9, name: 'B');

        $service = app(AdEligibilityService::class);

        // Total weight 10: roll 1 → A; rolls 2..10 → B
        $this->assertSame($a->id, $service->pickWeightedAmongTopPriority(collect([$a, $b]), 1)?->id);
        $this->assertSame($b->id, $service->pickWeightedAmongTopPriority(collect([$a, $b]), 2)?->id);
        $this->assertSame($b->id, $service->pickWeightedAmongTopPriority(collect([$a, $b]), 10)?->id);
    }

    private function makeCreative(int $priority, int $weight, string $name = 'card'): AdCreative
    {
        $brandUser = User::factory()->create(['is_official' => true]);
        $partner = BrandPartner::query()->create([
            'name' => 'Brand '.$name,
            'slug' => 'brand-'.Str::lower(Str::random(6)),
            'user_id' => $brandUser->id,
            'status' => BrandPartnerStatusEnum::Active,
        ]);

        $campaign = AdCampaign::query()->create([
            'brand_partner_id' => $partner->id,
            'name' => 'Campaign '.$name,
            'status' => AdCampaignStatusEnum::Active,
            'objective' => AdCampaignObjectiveEnum::Awareness,
            'product_family' => AdProductFamilyEnum::InFeed,
            'priority' => $priority,
            'surfaces' => [AdSurfaceEnum::HomeFeed->value],
            'slot_every_n' => 8,
            'max_ads_per_response' => 1,
        ]);

        $post = Post::query()->create([
            'user_id' => $brandUser->id,
            'type' => PostTypeEnum::Text,
            'body' => 'ad '.$name,
            'status' => PostStatusEnum::Ready,
            'distribution' => PostDistributionEnum::SponsoredOnly,
            'published_at' => now(),
        ]);

        $creative = AdCreative::query()->create([
            'campaign_id' => $campaign->id,
            'post_id' => $post->id,
            'name' => $name,
            'cta_label' => 'Learn more',
            'cta_url' => 'https://example.com',
            'status' => AdCreativeStatusEnum::Approved,
            'weight' => $weight,
        ]);

        $creative->setRelation('campaign', $campaign);

        return $creative;
    }
}
