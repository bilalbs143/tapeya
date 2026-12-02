<?php

namespace App\Services\Ad;

use App\Enums\Post\PostDistributionEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\BrandPartner;
use App\Models\Post;
use App\Models\User;
use App\Services\Post\PostService;
use App\Support\Media\MediaDisk;
use App\Support\Post\PostImageStorage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * Create a sponsored_only post authored as the brand partner's linked user (ops compose-as-brand).
 * Viewers see the partner name / logo via the sponsorship envelope, not this user.
 * Created sponsored_only from the start, so followers of the linked user are never notified.
 */
final class ComposeBrandPostService
{
    public function __construct(private readonly PostService $posts) {}

    /**
     * @param  array<string, mixed>  $data  Validated ComposeBrandPostRequest payload
     */
    public function compose(BrandPartner $partner, array $data, ?UploadedFile $image, ?UploadedFile $video): Post
    {
        /** @var User $user */
        $user = User::query()->findOrFail($partner->user_id);
        $base = [
            'body' => $data['body'] ?? null,
            'title' => $data['title'] ?? null,
            'distribution' => PostDistributionEnum::SponsoredOnly,
        ];

        $post = match (PostTypeEnum::from((string) $data['type'])) {
            PostTypeEnum::Text => $this->posts->createText($user, $base + [
                'background_id' => $data['background_id'] ?? null,
            ]),
            PostTypeEnum::Image => $this->posts->createImage($user, $base + [
                // Validated as exactly one image.
                'images' => [PostImageStorage::storePostImage($image)],
            ]),
            PostTypeEnum::Video => $this->composeVideo($user, $base, $data, $video),
        };

        return $post->loadMissing([User::socialSummaryWith(), 'video', 'media', 'hashtags']);
    }

    /**
     * @param  array<string, mixed>  $base
     * @param  array<string, mixed>  $data
     */
    private function composeVideo(User $user, array $base, array $data, UploadedFile $video): Post
    {
        $post = $this->posts->create($user, $base + [
            'client_duration_ms' => $data['client_duration_ms'] ?? null,
        ]);

        $title = trim((string) ($data['title'] ?? ''));
        if ($title !== '') {
            $post->forceFill(['title' => $title])->save();
        }

        $post->fillVideo([
            'original_path' => MediaDisk::storeUploaded($video, 'posts/videos/'.Str::uuid()),
            'file_size_bytes' => $video->getSize() ?: null,
        ]);

        return $this->posts->markOriginalUploaded($post);
    }
}
