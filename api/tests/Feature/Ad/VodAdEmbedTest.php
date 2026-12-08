<?php

namespace Tests\Feature\Ad;

use App\Enums\Ad\AdCampaignObjectiveEnum;
use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdCreativeStatusEnum;
use App\Enums\Ad\AdCtaTypeEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Drama\DramaVideoSourceEnum;
use App\Enums\Highlight\HighlightVideoSourceEnum;
use App\Enums\Post\PostDistributionEnum;
use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\AdCampaign;
use App\Models\AdCreative;
use App\Models\BrandPartner;
use App\Models\DramaEpisode;
use App\Models\DramaSerial;
use App\Models\Highlight;
use App\Models\Post;
use App\Models\PostMedia;
use App\Models\User;
use App\Settings\AdsSettings;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class VodAdEmbedTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        $ads = app(AdsSettings::class);
        $ads->enabled = 1;
        $ads->save();
    }

    public function test_guest_cannot_show_highlight(): void
    {
        $highlight = $this->makeHighlight();

        $this->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertUnauthorized();
    }

    public function test_authed_highlight_show_embeds_preroll_when_eligible(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightPreroll);
        $highlight = $this->makeHighlight();

        $this->actingAs($viewer, 'api')
            ->withHeader('X-Platform', 'web')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.preroll.surface', AdSurfaceEnum::HighlightPreroll->value)
            ->assertJsonPath('data.ad.preroll.sponsorship.is_sponsored', true)
            ->assertJsonPath('data.ad.overlay', null);
    }

    public function test_ads_allowed_false_returns_null_ad(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightPreroll);
        $highlight = $this->makeHighlight(['ads_allowed' => false]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad', null);
    }

    public function test_episode_inherits_serial_ads_allowed_and_embeds_ad(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::EntertainmentOverlay);
        $serial = DramaSerial::query()->create([
            'title' => 'Serial',
            'provider' => 'Tapeya',
            'is_active' => true,
            'ads_allowed' => true,
            'episodes_count' => 1,
        ]);
        $episode = DramaEpisode::query()->create([
            'drama_serial_id' => $serial->id,
            'episode_number' => 1,
            'title' => 'Ep 1',
            'video_source' => DramaVideoSourceEnum::YOUTUBE,
            'video' => 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            'is_active' => true,
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/drama-episodes/'.$episode->id)
            ->assertOk()
            ->assertJsonPath('data.ads_allowed', true)
            ->assertJsonPath('data.ad.overlay.surface', AdSurfaceEnum::EntertainmentOverlay->value)
            ->assertJsonPath('data.ad.preroll', null)
            ->assertJsonPath('data.ad.midroll', null)
            ->assertJsonPath('data.ad.midroll_cues_sec', [])
            ->assertJsonPath('data.ad.midroll_cues_auto', false);
    }

    public function test_youtube_highlight_skips_midroll_slot(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeHighlight([
            'duration_seconds' => 1_000,
            'ad_midroll_cues_sec' => [120],
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll', null)
            ->assertJsonPath('data.ad.midroll_cues_sec', [])
            ->assertJsonPath('data.ad.midroll_cues_auto', false);
    }

    public function test_upload_highlight_embeds_midroll_and_default_cues(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => 1_000,
        ]);

        $this->actingAs($viewer, 'api')
            ->withHeader('X-Platform', 'web')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll.surface', AdSurfaceEnum::HighlightMidroll->value)
            ->assertJsonPath('data.ad.midroll_cues_sec', [480])
            ->assertJsonPath('data.ad.midroll_cues_auto', true)
            ->assertJsonPath('data.ad.midroll_policy.interval_sec', 480)
            ->assertJsonPath('data.ad.midroll_policy.min_duration_sec', 480);
    }

    public function test_upload_highlight_respects_ads_settings_midroll_interval(): void
    {
        $ads = app(AdsSettings::class);
        $ads->vodMidrollIntervalSec = 300;
        $ads->vodMidrollMinDurationSec = 300;
        $ads->vodMidrollMaxCues = 2;
        $ads->save();

        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => 900,
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll_cues_sec', [300, 600])
            ->assertJsonPath('data.ad.midroll_cues_auto', true)
            ->assertJsonPath('data.ad.midroll_policy.interval_sec', 300)
            ->assertJsonPath('data.ad.midroll_policy.max_cues', 2);
    }

    public function test_upload_highlight_without_duration_sends_empty_cues_and_policy(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => null,
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll.surface', AdSurfaceEnum::HighlightMidroll->value)
            ->assertJsonPath('data.ad.midroll_cues_sec', [])
            ->assertJsonPath('data.ad.midroll_cues_auto', true)
            ->assertJsonPath('data.ad.midroll_policy.interval_sec', 480);
    }

    public function test_upload_highlight_midroll_cue_overrides_win(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => 1_000,
            'ad_midroll_cues_sec' => [150, 400],
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll_cues_sec', [150, 400])
            ->assertJsonPath('data.ad.midroll_cues_auto', false)
            ->assertJsonPath('data.ad.midroll_policy', null);
    }

    public function test_upload_highlight_empty_cues_means_no_midrolls(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => 2_000,
            'ad_midroll_cues_sec' => [],
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll.surface', AdSurfaceEnum::HighlightMidroll->value)
            ->assertJsonPath('data.ad.midroll_cues_sec', [])
            ->assertJsonPath('data.ad.midroll_cues_auto', false);
    }

    public function test_long_upload_highlight_gets_multiple_default_cues(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => 2_000,
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll_cues_sec', [480, 960, 1_440]);
    }

    public function test_short_upload_highlight_has_empty_default_cues(): void
    {
        $viewer = User::factory()->create();
        $this->createWatchCreative(AdSurfaceEnum::HighlightMidroll);
        $highlight = $this->makeUploadHighlight([
            'duration_seconds' => 300,
        ]);

        $this->actingAs($viewer, 'api')
            ->getJson('/api/v1/highlights/'.$highlight->id)
            ->assertOk()
            ->assertJsonPath('data.ad.midroll.surface', AdSurfaceEnum::HighlightMidroll->value)
            ->assertJsonPath('data.ad.midroll_cues_sec', []);
    }

    /**
     * @param  array<string, mixed>  $attrs
     */
    private function makeHighlight(array $attrs = []): Highlight
    {
        return Highlight::query()->create(array_merge([
            'title' => 'Clip',
            'video_source' => HighlightVideoSourceEnum::YOUTUBE,
            'video' => 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            'is_active' => true,
            'ads_allowed' => true,
        ], $attrs));
    }

    /**
     * @param  array<string, mixed>  $attrs
     */
    private function makeUploadHighlight(array $attrs = []): Highlight
    {
        return $this->makeHighlight(array_merge([
            'video_source' => HighlightVideoSourceEnum::UPLOAD,
            'video' => 'highlights/clip.mp4',
        ], $attrs));
    }

    private function createWatchCreative(AdSurfaceEnum $surface): AdCreative
    {
        $brandUser = User::factory()->create(['is_official' => true]);
        $partner = BrandPartner::query()->create([
            'name' => 'Brand',
            'slug' => 'brand-'.Str::lower(Str::random(6)),
            'user_id' => $brandUser->id,
            'status' => BrandPartnerStatusEnum::Active,
        ]);

        $campaign = AdCampaign::query()->create([
            'brand_partner_id' => $partner->id,
            'name' => 'Watch',
            'status' => AdCampaignStatusEnum::Active,
            'objective' => AdCampaignObjectiveEnum::Awareness,
            'product_family' => AdProductFamilyEnum::Watch,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addDays(3),
            'priority' => 10,
            'surfaces' => [$surface->value],
            'slot_every_n' => 8,
            'max_ads_per_response' => 1,
        ]);

        $post = Post::query()->create([
            'user_id' => $brandUser->id,
            'type' => PostTypeEnum::Image,
            'body' => 'Ad',
            'status' => PostStatusEnum::Ready,
            'distribution' => PostDistributionEnum::SponsoredOnly,
            'published_at' => now(),
        ]);
        PostMedia::query()->create([
            'post_id' => $post->id,
            'kind' => 'image',
            'path' => 'ads/banner.jpg',
            'width' => 1920,
            'height' => 600,
            'sort_order' => 0,
        ]);

        return AdCreative::query()->create([
            'campaign_id' => $campaign->id,
            'post_id' => $post->id,
            'name' => 'Banner',
            'cta_label' => 'Learn more',
            'cta_url' => 'https://example.com',
            'cta_type' => AdCtaTypeEnum::Url,
            'status' => AdCreativeStatusEnum::Approved,
            'weight' => 1,
        ]);
    }
}
