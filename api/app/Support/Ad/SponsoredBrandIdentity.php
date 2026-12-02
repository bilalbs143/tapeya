<?php

namespace App\Support\Ad;

use App\Models\AdCreative;
use App\Models\BrandPartner;
use App\Models\Post;
use App\Support\Media\MediaDisk;

/**
 * Public brand shown instead of the technical post author on sponsored posts
 * (e.g. "TM Sports" + logo rather than the partner's linked user).
 */
final class SponsoredBrandIdentity
{
    /**
     * @return array{name: ?string, logo_url: ?string, partner_id: ?int}
     */
    public static function fromPartner(?BrandPartner $partner): array
    {
        return [
            'name' => $partner?->name,
            'logo_url' => MediaDisk::url($partner?->logo_path),
            'partner_id' => $partner?->id,
        ];
    }

    /**
     * Display payload for a sponsored_only post opened outside an ad slot (detail / shared link).
     * Includes CTA + disclosure for the bar, but no campaign / creative ids so clients do not
     * log ad impressions from the detail read.
     *
     * @return array{
     *     name: ?string,
     *     logo_url: ?string,
     *     partner_id: ?int,
     *     title: ?string,
     *     disclosure_label: string,
     *     cta: array{label: ?string, url: ?string, type: string}
     * }|null
     */
    public static function forPost(Post $post): ?array
    {
        $creative = AdCreative::query()
            ->where('post_id', $post->id)
            ->with('campaign.brandPartner')
            ->latest('id')
            ->first();

        $partner = $creative?->campaign?->brandPartner;
        if (! $partner) {
            return null;
        }

        $headline = trim((string) ($creative->headline ?? ''));
        $brandName = trim((string) ($partner->name ?? ''));

        return [
            ...self::fromPartner($partner),
            'title' => $headline !== '' ? $headline : ($brandName !== '' ? $brandName : null),
            'disclosure_label' => $creative->disclosure_label ?: 'Sponsored',
            'cta' => [
                'label' => $creative->cta_label,
                'url' => $creative->cta_url,
                'type' => $creative->cta_type?->value ?? 'url',
            ],
        ];
    }
}
