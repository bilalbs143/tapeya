<?php

namespace Tests\Feature\Ad;

use App\Enums\Ad\AdCampaignObjectiveEnum;
use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdCreativeStatusEnum;
use App\Enums\Ad\AdCtaTypeEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Post\PostDistributionEnum;
use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Enums\User\UserTypeEnum;
use App\Events\PostPublished;
use App\Jobs\ExtractPostPosterJob;
use App\Jobs\ProcessPostVideoJob;
use App\Models\AdCampaign;
use App\Models\AdCreative;
use App\Models\BrandPartner;
use App\Models\User;
use App\Services\Post\PostService;
use App\Support\Media\MediaDisk;
use Database\Seeders\SystemSettingsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class ComposeBrandPostTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SystemSettingsSeeder::class);
        Storage::fake(MediaDisk::name());
    }

    public function test_admin_composes_sponsored_text_post(): void
    {
        [$admin, $partner] = $this->adminAndPartner();

        $response = $this->actingAs($admin, 'api')->postJson(
            '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post',
            [
                'type' => PostTypeEnum::Text->value,
                'body' => 'Half-time refresh',
                'title' => 'Pepsi',
            ]
        );

        $response->assertCreated()
            ->assertJsonPath('data.type', PostTypeEnum::Text->value)
            ->assertJsonPath('data.distribution', PostDistributionEnum::SponsoredOnly->value)
            ->assertJsonPath('data.body', 'Half-time refresh');

        $this->assertDatabaseHas('posts', [
            'id' => $response->json('data.id'),
            'user_id' => $partner->user_id,
            'distribution' => PostDistributionEnum::SponsoredOnly->value,
        ]);
    }

    public function test_compose_never_announces_to_linked_user_followers(): void
    {
        Event::fake([PostPublished::class]);
        Queue::fake();
        [$admin, $partner] = $this->adminAndPartner();
        $url = '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post';

        $this->actingAs($admin, 'api')->postJson($url, [
            'type' => PostTypeEnum::Text->value,
            'body' => 'Half-time refresh',
        ])->assertCreated();
        $this->actingAs($admin, 'api')->post($url, [
            'type' => PostTypeEnum::Image->value,
            'images' => [UploadedFile::fake()->image('kit.jpg', 800, 800)],
        ])->assertCreated();
        $this->actingAs($admin, 'api')->post($url, [
            'type' => PostTypeEnum::Video->value,
            'video' => UploadedFile::fake()->create('ad.mp4', 2048, 'video/mp4'),
        ])->assertCreated();

        Event::assertNotDispatched(PostPublished::class);
    }

    public function test_admin_composes_sponsored_image_post_with_upload(): void
    {
        [$admin, $partner] = $this->adminAndPartner();
        $image = UploadedFile::fake()->image('creative.jpg', 800, 800);

        $response = $this->actingAs($admin, 'api')->post(
            '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post',
            [
                'type' => PostTypeEnum::Image->value,
                'body' => 'Match day kit',
                'images' => [$image],
            ],
            ['Accept' => 'application/json']
        );

        $response->assertCreated()
            ->assertJsonPath('data.type', PostTypeEnum::Image->value)
            ->assertJsonPath('data.distribution', PostDistributionEnum::SponsoredOnly->value)
            ->assertJsonPath('data.status', PostStatusEnum::Ready->value);

        $this->assertNotEmpty($response->json('data.media'));
    }

    public function test_admin_composes_sponsored_video_post_and_queues_processing(): void
    {
        Queue::fake([ExtractPostPosterJob::class, ProcessPostVideoJob::class]);
        [$admin, $partner] = $this->adminAndPartner();
        $video = UploadedFile::fake()->create('break.mp4', 1024, 'video/mp4');

        $response = $this->actingAs($admin, 'api')->post(
            '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post',
            [
                'type' => PostTypeEnum::Video->value,
                'body' => '30s mid-roll',
                'video' => $video,
            ],
            ['Accept' => 'application/json']
        );

        $response->assertCreated()
            ->assertJsonPath('data.type', PostTypeEnum::Video->value)
            ->assertJsonPath('data.distribution', PostDistributionEnum::SponsoredOnly->value)
            ->assertJsonPath('data.status', PostStatusEnum::Processing->value);

        Queue::assertPushed(ProcessPostVideoJob::class);
        Queue::assertPushed(ExtractPostPosterJob::class);
    }

    public function test_compose_then_attach_creative(): void
    {
        [$admin, $partner] = $this->adminAndPartner();
        $campaign = AdCampaign::query()->create([
            'brand_partner_id' => $partner->id,
            'name' => 'Summer',
            'status' => AdCampaignStatusEnum::Active,
            'objective' => AdCampaignObjectiveEnum::Awareness,
            'product_family' => AdProductFamilyEnum::InFeed,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addDays(7),
            'priority' => 10,
            'surfaces' => [AdSurfaceEnum::HomeFeed->value],
            'slot_every_n' => 3,
            'max_ads_per_response' => 1,
            'targeting_json' => null,
        ]);

        $compose = $this->actingAs($admin, 'api')->postJson(
            '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post',
            [
                'type' => PostTypeEnum::Text->value,
                'body' => 'Attach me',
            ]
        );
        $compose->assertCreated();
        $postId = (int) $compose->json('data.id');

        $creative = $this->actingAs($admin, 'api')->postJson('/api/v1/admin/ad-creatives', [
            'campaign_id' => $campaign->id,
            'post_id' => $postId,
            'name' => 'Overlay card',
            'cta_label' => 'Shop',
            'cta_url' => 'https://example.com/kit',
            'cta_type' => AdCtaTypeEnum::Url->value,
            'disclosure_label' => 'Sponsored',
        ]);

        $creative->assertCreated()
            ->assertJsonPath('data.post_id', $postId)
            ->assertJsonPath('data.status', AdCreativeStatusEnum::PendingReview->value);

        $this->assertDatabaseHas('ad_creatives', [
            'id' => $creative->json('data.id'),
            'post_id' => $postId,
            'campaign_id' => $campaign->id,
        ]);
    }

    public function test_post_and_reel_detail_show_brand_instead_of_linked_user(): void
    {
        [$admin, $partner] = $this->adminAndPartner();
        $partner->update(['name' => 'TM Sports', 'logo_path' => 'brands/tm.png']);
        $campaign = AdCampaign::query()->create([
            'brand_partner_id' => $partner->id,
            'name' => 'Summer',
            'status' => AdCampaignStatusEnum::Active,
            'objective' => AdCampaignObjectiveEnum::Awareness,
            'product_family' => AdProductFamilyEnum::InFeed,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addDays(7),
            'priority' => 10,
            'surfaces' => [AdSurfaceEnum::HomeFeed->value],
            'slot_every_n' => 3,
            'max_ads_per_response' => 1,
            'targeting_json' => null,
        ]);
        $postId = (int) $this->actingAs($admin, 'api')->postJson(
            '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post',
            ['type' => PostTypeEnum::Text->value, 'body' => 'Kit drop']
        )->json('data.id');
        AdCreative::query()->create([
            'campaign_id' => $campaign->id,
            'post_id' => $postId,
            'name' => 'Card',
            'cta_label' => 'Shop',
            'cta_url' => 'https://example.com/kit',
            'cta_type' => AdCtaTypeEnum::Url,
            'disclosure_label' => 'Sponsored',
            'status' => AdCreativeStatusEnum::Approved,
            'weight' => 1,
        ]);

        $viewer = User::factory()->create();
        foreach (['/api/v1/posts/', '/api/v1/reels/'] as $prefix) {
            $this->actingAs($viewer, 'api')->getJson($prefix.$postId)
                ->assertOk()
                ->assertJsonPath('data.brand.name', 'TM Sports')
                ->assertJsonPath('data.brand.partner_id', $partner->id)
                ->assertJsonPath('data.brand.logo_url', MediaDisk::url('brands/tm.png'))
                ->assertJsonPath('data.brand.title', 'TM Sports')
                ->assertJsonPath('data.brand.disclosure_label', 'Sponsored')
                ->assertJsonPath('data.brand.cta.label', 'Shop')
                ->assertJsonPath('data.brand.cta.url', 'https://example.com/kit')
                ->assertJsonPath('data.brand.cta.type', 'url')
                ->assertJsonPath('data.sponsorship', null);
        }
    }

    public function test_organic_post_detail_has_no_brand(): void
    {
        $author = User::factory()->create();
        $post = app(PostService::class)->createText($author, ['body' => 'Hello']);

        $this->actingAs(User::factory()->create(), 'api')->getJson('/api/v1/posts/'.$post->id)
            ->assertOk()
            ->assertJsonMissingPath('data.brand');
    }

    public function test_image_compose_requires_images(): void
    {
        [$admin, $partner] = $this->adminAndPartner();

        $this->actingAs($admin, 'api')->postJson(
            '/api/v1/admin/brand-partners/'.$partner->id.'/compose-post',
            ['type' => PostTypeEnum::Image->value, 'body' => 'No files']
        )->assertStatus(422);
    }

    /**
     * @return array{0: User, 1: BrandPartner}
     */
    private function adminAndPartner(): array
    {
        $admin = User::factory()->create(['type' => UserTypeEnum::ADMINISTRATOR]);
        $brandUser = User::factory()->create([
            'is_official' => true,
            'nickname' => 'brand-'.Str::lower(Str::random(6)),
        ]);
        $partner = BrandPartner::query()->create([
            'name' => 'Acme',
            'slug' => 'acme-'.Str::lower(Str::random(6)),
            'user_id' => $brandUser->id,
            'status' => BrandPartnerStatusEnum::Active,
        ]);

        return [$admin, $partner];
    }
}
