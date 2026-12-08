<?php

namespace App\Services\Ad;

use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\AdCampaign;
use App\Models\Post;
use App\Models\PostMedia;

/**
 * Surface-group format gates for creatives (sponsored posts).
 *
 * | Group            | Accepts                                      |
 * |------------------|----------------------------------------------|
 * | Feed             | text / image / video (not repost)            |
 * | Pre-roll / break | image, or video ≤ max duration               |
 * | Overlay          | landscape banner image (width ≥ height)      |
 */
class AdCreativeFormatValidator
{
    public const MAX_BREAK_VIDEO_MS = 30_000;

    /**
     * Approve when the creative fits at least one campaign surface.
     * Serving filters per surface (see AdEligibilityService).
     *
     * @param  list<string>|null  $surfaces  Campaign surfaces; defaults to campaign.surfaces
     * @return list<string> Human-readable problems (empty = ok)
     */
    public function problems(Post $post, AdCampaign $campaign, ?array $surfaces = null): array
    {
        $post->loadMissing(['media', 'video']);
        $surfaces = $surfaces ?? ($campaign->surfaces ?? []);
        if (! is_array($surfaces) || $surfaces === []) {
            return ['Campaign has no surfaces.'];
        }

        $enums = [];
        foreach ($surfaces as $raw) {
            if (! is_string($raw)) {
                continue;
            }
            $surface = AdSurfaceEnum::tryFrom($raw);
            if ($surface) {
                $enums[] = $surface;
            }
        }

        if ($enums === []) {
            return ['Campaign has no valid surfaces.'];
        }

        $unionProblems = [];
        foreach ($enums as $surface) {
            $surfaceProblems = $this->problemsForSurface($post, $surface);
            if ($surfaceProblems === []) {
                return [];
            }
            $unionProblems = array_merge($unionProblems, $surfaceProblems);
        }

        return array_values(array_unique(array_merge(
            ['Creative does not fit any campaign surface.'],
            $unionProblems,
        )));
    }

    public function fitsSurface(Post $post, AdSurfaceEnum $surface): bool
    {
        return $this->problemsForSurface($post, $surface) === [];
    }

    /**
     * @return list<string>
     */
    public function problemsForSurface(Post $post, AdSurfaceEnum $surface): array
    {
        if ($post->type === PostTypeEnum::Repost) {
            return ['Repost posts cannot be used as ad creatives.'];
        }

        if ($surface->isFeedSurface()) {
            return $this->feedProblems($post, $surface);
        }

        if ($this->isBreakSurface($surface)) {
            return $this->breakProblems($post, $surface);
        }

        if ($this->isOverlaySurface($surface)) {
            return $this->overlayProblems($post, $surface);
        }

        return [];
    }

    public function isBreakSurface(AdSurfaceEnum $surface): bool
    {
        return $surface === AdSurfaceEnum::LiveBreak
            || $surface === AdSurfaceEnum::HighlightPreroll
            || $surface === AdSurfaceEnum::HighlightMidroll
            || $surface === AdSurfaceEnum::EntertainmentPreroll
            || $surface === AdSurfaceEnum::EntertainmentMidroll;
    }

    public function isOverlaySurface(AdSurfaceEnum $surface): bool
    {
        return $surface === AdSurfaceEnum::LiveOverlay
            || $surface === AdSurfaceEnum::HighlightOverlay
            || $surface === AdSurfaceEnum::EntertainmentOverlay;
    }

    /**
     * @return list<string>
     */
    private function feedProblems(Post $post, AdSurfaceEnum $surface): array
    {
        if ($surface === AdSurfaceEnum::ReelsFeed && $post->type !== PostTypeEnum::Video) {
            return ['Reels feed creatives must be video posts.'];
        }

        if (! in_array($post->type, [PostTypeEnum::Text, PostTypeEnum::Image, PostTypeEnum::Video], true)) {
            return ['Feed creatives must be text, image, or video posts.'];
        }

        return [];
    }

    /**
     * @return list<string>
     */
    private function breakProblems(Post $post, AdSurfaceEnum $surface): array
    {
        $label = $surface->label();

        if ($post->type === PostTypeEnum::Image) {
            if (! $this->primaryImage($post)) {
                return ["{$label} image creatives need at least one image."];
            }

            return [];
        }

        if ($post->type === PostTypeEnum::Video) {
            $duration = $post->video?->duration_ms;
            if ($duration === null || $duration <= 0) {
                return ["{$label} video creatives need a known duration."];
            }
            if ($duration > self::MAX_BREAK_VIDEO_MS) {
                $maxSec = (int) (self::MAX_BREAK_VIDEO_MS / 1000);

                return ["{$label} video must be {$maxSec}s or shorter."];
            }

            return [];
        }

        return ["{$label} creatives must be an image or a short video."];
    }

    /**
     * @return list<string>
     */
    private function overlayProblems(Post $post, AdSurfaceEnum $surface): array
    {
        $label = $surface->label();

        if ($post->type !== PostTypeEnum::Image) {
            return ["{$label} creatives must be a landscape banner image."];
        }

        $image = $this->primaryImage($post);
        if (! $image) {
            return ["{$label} creatives need at least one image."];
        }

        $width = (int) ($image->width ?? 0);
        $height = (int) ($image->height ?? 0);
        if ($width <= 0 || $height <= 0) {
            return ["{$label} banner image needs width/height metadata."];
        }
        if ($width < $height) {
            return ["{$label} banner must be landscape (width ≥ height)."];
        }

        return [];
    }

    private function primaryImage(Post $post): ?PostMedia
    {
        $media = $post->relationLoaded('media') ? $post->media : $post->media()->get();

        return $media
            ->filter(static fn (PostMedia $m): bool => ($m->kind ?? '') === 'image')
            ->sortBy('sort_order')
            ->first();
    }
}
