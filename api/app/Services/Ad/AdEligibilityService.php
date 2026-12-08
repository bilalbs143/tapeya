<?php

namespace App\Services\Ad;

use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdCreativeStatusEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Post\PostStatusEnum;
use App\Models\AdCampaign;
use App\Models\AdCreative;
use App\Models\Post;
use App\Models\User;
use App\Settings\AdsSettings;
use App\Support\Ad\SponsoredBrandIdentity;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

class AdEligibilityService
{
    public function __construct(
        private readonly AdsSettings $adsSettings,
        private readonly AdCreativeFormatValidator $formatValidator,
    ) {}

    public function adsEnabled(): bool
    {
        return $this->adsSettings->isEnabled();
    }

    /**
     * @param  array{platform?: string|null, country?: string|null}  $viewerContext
     * @param  list<int>  $excludeCreativeIds
     */
    public function pickCreativeForSurface(
        AdSurfaceEnum $surface,
        array $viewerContext = [],
        ?CarbonInterface $at = null,
        array $excludeCreativeIds = [],
    ): ?AdCreative {
        if (! $this->adsEnabled()) {
            return null;
        }

        $at = $at ?? now();

        $creatives = $this->servableCreativesForSurface($surface, $viewerContext, $at);
        if ($excludeCreativeIds !== []) {
            $exclude = array_fill_keys(array_map('intval', $excludeCreativeIds), true);
            $creatives = $creatives
                ->reject(static fn (AdCreative $c): bool => isset($exclude[(int) $c->id]))
                ->values();
        }

        return $this->pickWeightedAmongTopPriority($creatives);
    }

    /**
     * Among creatives from the highest campaign priority, pick by weight.
     * Weight defaults to 1 when missing/zero.
     *
     * @param  Collection<int, AdCreative>  $creatives
     * @param  int|null  $deterministicRoll  1..totalWeight for tests only
     */
    public function pickWeightedAmongTopPriority(Collection $creatives, ?int $deterministicRoll = null): ?AdCreative
    {
        if ($creatives->isEmpty()) {
            return null;
        }

        $maxPriority = (int) $creatives->max(
            static fn (AdCreative $c): int => (int) ($c->campaign?->priority ?? 0)
        );

        $band = $creatives
            ->filter(static fn (AdCreative $c): bool => (int) ($c->campaign?->priority ?? 0) === $maxPriority)
            ->sortBy('id')
            ->values();

        if ($band->count() === 1) {
            return $band->first();
        }

        $weights = $band->map(
            static fn (AdCreative $c): int => max(1, (int) ($c->weight ?? 1))
        )->all();
        $totalWeight = array_sum($weights);
        $roll = $deterministicRoll ?? random_int(1, $totalWeight);
        $roll = max(1, min($totalWeight, $roll));

        $cursor = 0;
        foreach ($band as $index => $creative) {
            $cursor += $weights[$index];
            if ($roll <= $cursor) {
                return $creative;
            }
        }

        return $band->last();
    }

    /**
     * Dry-run reasons for admin eligibility preview.
     *
     * @param  array{platform?: string|null, country?: string|null}  $viewerContext
     * @return array{servable: bool, reasons: list<string>, would_select_creative_id: int|null, viewer_id: int|null}
     */
    public function previewCampaign(
        AdCampaign $campaign,
        AdSurfaceEnum $surface,
        array $viewerContext = [],
        ?CarbonInterface $at = null,
        ?User $viewer = null,
    ): array {
        $at = $at ?? now();
        $reasons = [];

        if (! $this->adsEnabled()) {
            $reasons[] = 'ads_disabled';
        }

        $campaign->loadMissing(['brandPartner', 'creatives']);

        $partner = $campaign->brandPartner;
        if (! $partner || $partner->status !== BrandPartnerStatusEnum::Active) {
            $reasons[] = match ($partner?->status) {
                BrandPartnerStatusEnum::Archived => 'partner_archived',
                BrandPartnerStatusEnum::Paused => 'partner_paused',
                BrandPartnerStatusEnum::Draft => 'partner_draft',
                default => 'partner_inactive',
            };
        }

        if ($campaign->status !== AdCampaignStatusEnum::Active) {
            $reasons[] = 'campaign_'.$campaign->status->value;
        }

        if (($campaign->starts_at && $at->lt($campaign->starts_at))
            || ($campaign->ends_at && $at->gte($campaign->ends_at))) {
            $reasons[] = 'outside_flight_window';
        }

        $surfaces = $campaign->surfaces ?? [];
        if (! in_array($surface->value, $surfaces, true)) {
            $reasons[] = 'surface_mismatch';
        }

        $reasons = array_merge($reasons, $this->targetingMismatchReasons($campaign->targeting_json, $viewerContext));

        $approved = $campaign->creatives
            ->filter(fn (AdCreative $c) => $c->status === AdCreativeStatusEnum::Approved)
            ->filter(function (AdCreative $c) use ($surface): bool {
                $c->loadMissing(['post.media', 'post.video']);
                $post = $c->post;

                return $post !== null && $this->formatValidator->fitsSurface($post, $surface);
            })
            ->values();

        if ($approved->isEmpty()) {
            $pending = $campaign->creatives->contains(
                fn (AdCreative $c) => $c->status === AdCreativeStatusEnum::PendingReview
            );
            $reasons[] = $pending ? 'creative_pending_review' : 'no_approved_creative';
        }

        $reasons = array_values(array_unique($reasons));
        $servable = $reasons === [];

        // Attach campaign for priority banding (single campaign → one band → weighted).
        $approved->each(static function (AdCreative $creative) use ($campaign): void {
            $creative->setRelation('campaign', $campaign);
        });

        return [
            'servable' => $servable,
            'reasons' => $reasons,
            'would_select_creative_id' => $servable
                ? $this->pickWeightedAmongTopPriority($approved)?->id
                : null,
            'viewer_id' => $viewer?->id,
        ];
    }

    /**
     * Accept events when occurred_at is inside the flight window, and ingest is
     * still within 72h after campaign end (late mobile sync).
     */
    public function canIngestEvent(AdCreative $creative, CarbonInterface $occurredAt): bool
    {
        $creative->loadMissing(['campaign']);
        $campaign = $creative->campaign;
        if (! $campaign) {
            return false;
        }

        if ($creative->status === AdCreativeStatusEnum::Rejected) {
            return false;
        }

        if ($campaign->starts_at && $occurredAt->lt($campaign->starts_at)) {
            return false;
        }

        if ($campaign->ends_at && $occurredAt->gte($campaign->ends_at)) {
            return false;
        }

        if ($campaign->ends_at && now()->gte($campaign->ends_at->copy()->addHours(72))) {
            return false;
        }

        return true;
    }

    /**
     * @param  array{platform?: string|null, country?: string|null}  $viewerContext
     * @return Collection<int, AdCreative>
     */
    public function servableCreativesForSurface(
        AdSurfaceEnum $surface,
        array $viewerContext = [],
        ?CarbonInterface $at = null,
    ): Collection {
        $at = $at ?? now();

        return AdCreative::query()
            ->where('status', AdCreativeStatusEnum::Approved)
            ->whereHas('campaign', function ($q) use ($surface, $at) {
                $q->where('status', AdCampaignStatusEnum::Active)
                    ->where(function ($q2) use ($at) {
                        $q2->whereNull('starts_at')->orWhere('starts_at', '<=', $at);
                    })
                    ->where(function ($q2) use ($at) {
                        $q2->whereNull('ends_at')->orWhere('ends_at', '>', $at);
                    })
                    ->whereJsonContains('surfaces', $surface->value)
                    ->whereHas('brandPartner', fn ($bp) => $bp->where('status', BrandPartnerStatusEnum::Active));
            })
            ->whereHas('post', function ($q) {
                $q->whereNotNull('published_at')
                    ->where('status', PostStatusEnum::Ready);
            })
            ->with(['campaign.brandPartner', 'post.user', 'post.video', 'post.media'])
            ->get()
            ->filter(fn (AdCreative $c) => $this->targetingMatches($c->campaign?->targeting_json, $viewerContext))
            ->filter(function (AdCreative $c) use ($surface): bool {
                $post = $c->post;

                return $post !== null && $this->formatValidator->fitsSurface($post, $surface);
            })
            ->values();
    }

    /**
     * @param  array<string, mixed>|null  $targeting
     * @param  array{platform?: string|null, country?: string|null}  $viewerContext
     */
    public function targetingMatches(?array $targeting, array $viewerContext): bool
    {
        return $this->targetingMismatchReasons($targeting, $viewerContext) === [];
    }

    /**
     * @param  array<string, mixed>|null  $targeting
     * @param  array{platform?: string|null, country?: string|null}  $viewerContext
     * @return list<string>
     */
    public function targetingMismatchReasons(?array $targeting, array $viewerContext): array
    {
        if ($targeting === null || $targeting === []) {
            return [];
        }

        $reasons = [];

        $platforms = $targeting['platforms'] ?? [];
        if (is_array($platforms) && $platforms !== []) {
            $platform = strtolower((string) ($viewerContext['platform'] ?? ''));
            if ($platform === '' || ! in_array($platform, $platforms, true)) {
                $reasons[] = 'targeting_platform_mismatch';
            }
        }

        $countries = $targeting['countries'] ?? [];
        if (is_array($countries) && $countries !== []) {
            $country = strtoupper((string) ($viewerContext['country'] ?? ''));
            if ($country === '' || ! in_array($country, $countries, true)) {
                $reasons[] = 'targeting_country_mismatch';
            }
        }

        return $reasons;
    }

    /**
     * @return array<string, mixed>
     */
    public function sponsorshipEnvelope(AdCreative $creative): array
    {
        $creative->loadMissing(['campaign.brandPartner']);
        $partner = $creative->campaign?->brandPartner;

        $headline = trim((string) ($creative->headline ?? ''));
        $brandName = trim((string) ($partner?->name ?? ''));
        $title = $headline !== '' ? $headline : ($brandName !== '' ? $brandName : null);

        return [
            'is_sponsored' => true,
            'campaign_id' => $creative->campaign_id,
            'creative_id' => $creative->id,
            'disclosure_label' => $creative->disclosure_label ?: 'Sponsored',
            'title' => $title,
            'cta' => [
                'label' => $creative->cta_label,
                'url' => $creative->cta_url,
                'type' => $creative->cta_type?->value ?? 'url',
            ],
            'brand' => SponsoredBrandIdentity::fromPartner($partner),
        ];
    }

    public function attachSponsorship(Post $post, AdCreative $creative): Post
    {
        $post->setAttribute('sponsorship', $this->sponsorshipEnvelope($creative));

        return $post;
    }
}
