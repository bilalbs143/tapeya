<?php

namespace App\Support\Ad;

use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\AdCreative;
use App\Models\Post;
use App\Services\Ad\AdEligibilityService;
use App\Support\Media\MediaDisk;

/**
 * Watch VOD (highlight / entertainment) creative payload for detail bootstrap.
 */
final class VodAdViewerPayload
{
    /**
     * @return array<string, mixed>|null
     */
    public static function fromCreative(?AdCreative $creative, AdSurfaceEnum $surface): ?array
    {
        if (! $creative) {
            return null;
        }

        $creative->loadMissing([
            'campaign.brandPartner',
            'post.media',
            'post.video',
        ]);

        $post = $creative->post;
        if (! $post) {
            return null;
        }

        $envelope = app(AdEligibilityService::class)->sponsorshipEnvelope($creative);

        return [
            'surface' => $surface->value,
            'campaign_id' => $creative->campaign_id,
            'creative_id' => $creative->id,
            'post_id' => $creative->post_id,
            'sponsorship' => $envelope,
            'creative' => self::creativeBlock($creative->id, $post),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function creativeBlock(int $creativeId, Post $post): array
    {
        $type = $post->type ?? PostTypeEnum::Text;
        $isVideo = $type === PostTypeEnum::Video;
        $playback = $isVideo ? $post->playbackPayload() : null;

        return [
            'id' => $creativeId,
            'post_id' => $post->id,
            'type' => $type->value,
            'body' => $post->body,
            'cover_url' => MediaDisk::url($post->cover_path) ?? $post->thumbnailUrl(),
            'media' => $post->relationLoaded('media')
                ? $post->media->map(fn ($m) => [
                    'id' => $m->id,
                    'kind' => $m->kind,
                    'url' => MediaDisk::url($m->path),
                    'width' => $m->width,
                    'height' => $m->height,
                    'sort_order' => $m->sort_order,
                ])->values()->all()
                : [],
            'playback' => $playback === null ? null : [
                'type' => $playback['type'],
                'url' => $playback['url'],
                'poster_url' => $post->thumbnailUrl(),
                'hls_url' => $playback['hls_url'],
                'is_processed' => $playback['is_processed'],
            ],
        ];
    }
}
