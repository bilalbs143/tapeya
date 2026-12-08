<?php

namespace Tests\Unit\Services\Ad;

use App\Enums\Ad\AdCampaignObjectiveEnum;
use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\AdCampaign;
use App\Models\BrandPartner;
use App\Models\Post;
use App\Models\PostMedia;
use App\Models\User;
use App\Services\Ad\AdCreativeFormatValidator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesVideoPosts;
use Tests\TestCase;

class AdCreativeFormatValidatorTest extends TestCase
{
    use CreatesVideoPosts;
    use RefreshDatabase;

    public function test_overlay_requires_landscape_image(): void
    {
        $validator = app(AdCreativeFormatValidator::class);

        $portrait = $this->imagePost(1080, 1920);
        $problems = $validator->problemsForSurface($portrait, AdSurfaceEnum::LiveOverlay);
        $this->assertNotEmpty($problems);

        $landscape = $this->imagePost(1920, 400);
        $this->assertSame([], $validator->problemsForSurface($landscape, AdSurfaceEnum::LiveOverlay));
    }

    public function test_break_rejects_long_video(): void
    {
        $validator = app(AdCreativeFormatValidator::class);
        $user = User::factory()->create();

        $long = $this->makeVideoPost($user, [
            'body' => 'long',
            'status' => PostStatusEnum::Ready,
            'published_at' => now(),
            'duration_ms' => 45_000,
        ]);
        $this->assertNotEmpty($validator->problemsForSurface($long->load(['media', 'video']), AdSurfaceEnum::HighlightPreroll));

        $short = $this->makeVideoPost($user, [
            'body' => 'short',
            'status' => PostStatusEnum::Ready,
            'published_at' => now(),
            'duration_ms' => 12_000,
        ]);
        $this->assertSame([], $validator->problemsForSurface($short->load(['media', 'video']), AdSurfaceEnum::LiveBreak));
        $this->assertSame([], $validator->problemsForSurface($short->load(['media', 'video']), AdSurfaceEnum::HighlightMidroll));
        $this->assertSame([], $validator->problemsForSurface($short->load(['media', 'video']), AdSurfaceEnum::EntertainmentMidroll));
    }

    public function test_reels_requires_video(): void
    {
        $validator = app(AdCreativeFormatValidator::class);
        $image = $this->imagePost(1080, 1350);

        $this->assertNotEmpty($validator->problemsForSurface($image, AdSurfaceEnum::ReelsFeed));
    }

    public function test_approve_when_creative_fits_any_campaign_surface(): void
    {
        $validator = app(AdCreativeFormatValidator::class);
        $user = User::factory()->create(['is_official' => true]);
        $partner = BrandPartner::query()->create([
            'name' => 'Brand',
            'slug' => 'brand-'.Str::lower(Str::random(6)),
            'user_id' => $user->id,
            'status' => BrandPartnerStatusEnum::Active,
        ]);
        $campaign = AdCampaign::query()->create([
            'brand_partner_id' => $partner->id,
            'name' => 'Live',
            'status' => AdCampaignStatusEnum::Active,
            'objective' => AdCampaignObjectiveEnum::Awareness,
            'product_family' => AdProductFamilyEnum::Watch,
            'surfaces' => [
                AdSurfaceEnum::LiveBreak->value,
                AdSurfaceEnum::LiveOverlay->value,
            ],
            'slot_every_n' => 8,
            'max_ads_per_response' => 1,
        ]);

        $video = $this->makeVideoPost($user, [
            'body' => 'break video',
            'status' => PostStatusEnum::Ready,
            'published_at' => now(),
            'duration_ms' => 12_000,
        ])->load(['media', 'video']);

        // Video fits Live Break but not Live Overlay — still approvable.
        $this->assertSame([], $validator->problems($video, $campaign));
        $this->assertTrue($validator->fitsSurface($video, AdSurfaceEnum::LiveBreak));
        $this->assertFalse($validator->fitsSurface($video, AdSurfaceEnum::LiveOverlay));
    }

    private function imagePost(int $width, int $height): Post
    {
        $user = User::factory()->create();
        $post = Post::query()->create([
            'user_id' => $user->id,
            'type' => PostTypeEnum::Image,
            'body' => 'banner',
            'status' => PostStatusEnum::Ready,
            'published_at' => now(),
        ]);
        PostMedia::query()->create([
            'post_id' => $post->id,
            'kind' => 'image',
            'path' => 'ads/banner.jpg',
            'width' => $width,
            'height' => $height,
            'sort_order' => 0,
        ]);

        return $post->load(['media', 'video']);
    }
}
