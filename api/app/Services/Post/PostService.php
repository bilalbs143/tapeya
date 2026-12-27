<?php

namespace App\Services\Post;

use App\Enums\Post\PostBackgroundId;
use App\Enums\Post\PostDistributionEnum;
use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Events\Broadcast\Post\PostProcessingUpdated;
use App\Events\PostPublished;
use App\Jobs\CleanupPostMediaJob;
use App\Jobs\ExtractPostPosterJob;
use App\Jobs\ProcessPostVideoJob;
use App\Models\Post;
use App\Models\PostMedia;
use App\Models\User;
use App\Support\Media\MediaDisk;
use Illuminate\Support\Facades\DB;

class PostService
{
    /**
     * Create a video post shell awaiting original upload.
     *
     * @param  array{caption?: string|null, body?: string|null, client_duration_ms?: int|null}  $data
     */
    public function create(User $user, array $data): Post
    {
        $body = $data['body'] ?? $data['caption'] ?? null;

        $post = DB::transaction(function () use ($user, $body, $data) {
            $post = Post::query()->create([
                'user_id' => $user->id,
                'type' => PostTypeEnum::Video,
                'body' => isset($body) ? trim((string) $body) : null,
                'status' => PostStatusEnum::Uploading,
                'distribution' => self::distribution($data),
            ]);

            $post->video()->create([
                'duration_ms' => $data['client_duration_ms'] ?? null,
            ]);

            return $post;
        });

        app(PostHashtagParser::class)->syncForPost($post);

        return $post->load('video');
    }

    /**
     * Immediate-publish text post.
     *
     * @param  array{body: string, title?: string|null, background_id?: string|null}  $data
     */
    public function createText(User $user, array $data): Post
    {
        $body = trim((string) ($data['body'] ?? ''));
        if ($body === '') {
            throw new \InvalidArgumentException('Text posts require a body.');
        }

        $backgroundId = PostBackgroundId::normalize($data['background_id'] ?? null);

        $post = DB::transaction(function () use ($user, $body, $backgroundId, $data) {
            $post = Post::query()->create([
                'user_id' => $user->id,
                'type' => PostTypeEnum::Text,
                'title' => isset($data['title']) ? trim((string) $data['title']) : null,
                'body' => $body,
                'background_id' => $backgroundId,
                'status' => PostStatusEnum::Ready,
                'distribution' => self::distribution($data),
                'published_at' => now(),
            ]);

            $this->bumpPostsCount((int) $user->id, 1);

            return $post;
        });

        app(PostHashtagParser::class)->syncForPost($post);
        $this->announcePublished($post);

        return $post->fresh(['user', 'hashtags']) ?? $post;
    }

    /**
     * Immediate-publish image post (paths already stored or passed).
     *
     * @param  array{body?: string|null, title?: string|null, images: list<array{path: string, disk?: string|null, mime?: string|null, width?: int|null, height?: int|null, size_bytes?: int|null}>}  $data
     */
    public function createImage(User $user, array $data): Post
    {
        $images = $data['images'] ?? [];
        if ($images === []) {
            throw new \InvalidArgumentException('Image posts require at least one image.');
        }

        $body = isset($data['body']) ? trim((string) $data['body']) : null;
        if ($body === '') {
            $body = null;
        }

        $post = DB::transaction(function () use ($user, $body, $data, $images) {
            $cover = MediaDisk::requirePath($images[0]['path'] ?? null);
            $post = Post::query()->create([
                'user_id' => $user->id,
                'type' => PostTypeEnum::Image,
                'title' => isset($data['title']) ? trim((string) $data['title']) : null,
                'body' => $body,
                'status' => PostStatusEnum::Ready,
                'cover_path' => $cover,
                'distribution' => self::distribution($data),
                'published_at' => now(),
            ]);

            foreach (array_values($images) as $i => $image) {
                $path = MediaDisk::requirePath($image['path'] ?? null);
                PostMedia::query()->create([
                    'post_id' => $post->id,
                    'kind' => 'image',
                    'path' => $path,
                    'disk' => $image['disk'] ?? MediaDisk::name(),
                    'mime' => $image['mime'] ?? null,
                    'width' => $image['width'] ?? null,
                    'height' => $image['height'] ?? null,
                    'size_bytes' => $image['size_bytes'] ?? null,
                    'sort_order' => $i,
                ]);
            }

            $this->bumpPostsCount((int) $user->id, 1);

            return $post;
        });

        app(PostHashtagParser::class)->syncForPost($post);
        $this->announcePublished($post->load('media'));

        return $post->fresh(['user', 'media', 'hashtags']) ?? $post;
    }

    private function bumpPostsCount(int $userId, int $delta): void
    {
        if ($delta === 0) {
            return;
        }

        if ($delta > 0) {
            User::query()->whereKey($userId)->update([
                'posts_count' => DB::raw('COALESCE(posts_count, 0) + '.abs($delta)),
            ]);

            return;
        }

        User::query()
            ->whereKey($userId)
            ->where('posts_count', '>', 0)
            ->update([
                'posts_count' => DB::raw('COALESCE(posts_count, 0) - '.abs($delta)),
            ]);
    }

    /**
     * Sync caption @mentions and notify users newly mentioned on a Ready post.
     */
    private function syncCaptionMentions(Post $post): void
    {
        $status = $post->status instanceof PostStatusEnum
            ? $post->status
            : PostStatusEnum::tryFrom((string) $post->status);
        if ($status !== PostStatusEnum::Ready) {
            return;
        }

        $newIds = app(PostMentionSync::class)->syncForPost($post);
        if ($newIds === []) {
            return;
        }

        $post->loadMissing('user');
        $actor = $post->user;
        if (! $actor) {
            return;
        }

        app(PostCaptionMentionNotifier::class)->notifyNewMentions($post, $actor, $newIds);
    }

    /**
     * @param  array{caption?: string|null, body?: string|null}  $data
     */
    public function updateCaption(Post $post, array $data): Post
    {
        if (array_key_exists('body', $data) || array_key_exists('caption', $data)) {
            $post->body = $data['body'] ?? $data['caption'];
            $post->save();
            app(PostHashtagParser::class)->syncForPost($post);
            $this->syncCaptionMentions($post);
        }

        return $post->fresh(['video']) ?? $post;
    }

    /**
     * Admin moderation update — status/body.
     *
     * @param  array{status?: string|null, body?: string|null, caption?: string|null}  $data
     */
    public function adminUpdate(Post $post, array $data): Post
    {
        $bodyTouched = array_key_exists('body', $data) || array_key_exists('caption', $data);
        if ($bodyTouched) {
            $post->body = $data['body'] ?? $data['caption'];
        }

        if (array_key_exists('status', $data) && $data['status'] !== null && $data['status'] !== '') {
            $post->status = PostStatusEnum::from($data['status']);
        }

        $post->save();

        if ($bodyTouched) {
            app(PostHashtagParser::class)->syncForPost($post);
            $this->syncCaptionMentions($post);
        }

        return $post->fresh(['video', 'media', 'user']) ?? $post;
    }

    /**
     * Called after the original video file is stored on media_disk.
     */
    public function markOriginalUploaded(Post $post): Post
    {
        $firstPublish = false;

        $published = DB::transaction(function () use ($post, &$firstPublish) {
            $post->refresh();
            $post->loadMissing('video');

            if ($post->status === PostStatusEnum::Ready) {
                return $post;
            }

            $firstPublish = $post->published_at === null;

            $post->forceFill([
                'status' => PostStatusEnum::Processing,
                'published_at' => $post->published_at ?? now(),
            ])->save();

            $post->fillVideo([
                'processing_error' => null,
                'file_size_bytes' => $this->resolveOriginalSize($post),
            ]);

            if ($firstPublish) {
                $this->bumpVideoPostCount((int) $post->user_id, 1);
            }

            ExtractPostPosterJob::dispatch($post->id, true);
            ProcessPostVideoJob::dispatch($post->id);
            event(new PostProcessingUpdated($post->fresh(['video']) ?? $post));

            return $post->fresh(['video']) ?? $post;
        });

        if ($firstPublish && $published) {
            $this->announcePublished($published);
        }

        return $published;
    }

    /**
     * Follower push / inbox / mention fan-out. Sponsored-only posts are ads served by the
     * ad engine, not news from the author, so they never announce to followers.
     */
    private function announcePublished(Post $post): void
    {
        if ($post->distribution === PostDistributionEnum::SponsoredOnly) {
            return;
        }

        event(new PostPublished($post));
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private static function distribution(array $data): PostDistributionEnum
    {
        $value = $data['distribution'] ?? null;

        return $value instanceof PostDistributionEnum ? $value : PostDistributionEnum::Organic;
    }

    public function markFailed(Post $post, string $message): void
    {
        $wasCounted = $post->published_at !== null
            && in_array($post->status, [PostStatusEnum::Processing, PostStatusEnum::Ready], true);

        $post->forceFill([
            'status' => PostStatusEnum::Failed,
        ])->save();

        $post->fillVideo([
            'processing_error' => $message,
        ]);

        if ($wasCounted) {
            $this->bumpVideoPostCount((int) $post->user_id, -1);
        }

        event(new PostProcessingUpdated($post->load('video')));
    }

    /**
     * A processing post whose stream already exists only lost its status (a reprocess that arrived
     * mid-encode, or one whose re-encode failed). Put it back instead of failing a video people can watch.
     */
    public function restoreIfPlayable(Post $post): bool
    {
        $master = $post->videoRaw('hls_master_path');

        if ($post->status !== PostStatusEnum::Processing || blank($master) || ! MediaDisk::exists((string) $master)) {
            return false;
        }

        $post->forceFill([
            'status' => PostStatusEnum::Ready,
            'published_at' => $post->published_at ?? now(),
        ])->save();

        $post->fillVideo([
            'processing_error' => null,
            'ready_at' => $post->video?->ready_at ?? now(),
        ]);

        event(new PostProcessingUpdated($post->load('video')));

        return true;
    }

    /**
     * Owner delete: SoftDeletes for published content; hard-purge unfinished upload shells.
     */
    public function remove(Post $post): void
    {
        if ($this->isUnfinishedUploadShell($post)) {
            $this->purge($post);

            return;
        }

        $this->decrementPublicationCounts($post);
        $this->decrementRepostParentCount($post);
        app(PostHashtagParser::class)->detachAllForPost($post);
        $post->delete();
    }

    /**
     * Hard delete + media cleanup (admin destroy, abandoned upload GC).
     * If the row was already soft-deleted, counts/hashtags were adjusted then — skip a second pass.
     */
    public function purge(Post $post): void
    {
        if (! $post->trashed()) {
            $this->decrementPublicationCounts($post);
            $this->decrementRepostParentCount($post);
            app(PostHashtagParser::class)->detachAllForPost($post);
        }

        $snapshot = app(PostMediaCleanupService::class)->snapshot($post);
        $post->forceDelete();
        CleanupPostMediaJob::dispatch($snapshot);
    }

    /** Never-finished upload shell — safe to force-delete without SoftDeletes. */
    private function isUnfinishedUploadShell(Post $post): bool
    {
        return $post->published_at === null
            && in_array($post->status, [
                PostStatusEnum::Uploading,
                PostStatusEnum::Processing,
                PostStatusEnum::Failed,
            ], true);
    }

    /** Undo create/publish counter bumps when a live post leaves the catalog. */
    private function decrementPublicationCounts(Post $post): void
    {
        if ($post->published_at === null) {
            return;
        }

        if (! in_array($post->status, [PostStatusEnum::Processing, PostStatusEnum::Ready], true)) {
            return;
        }

        if ($post->type === PostTypeEnum::Video) {
            $this->bumpVideoPostCount((int) $post->user_id, -1);

            return;
        }

        $this->bumpPostsCount((int) $post->user_id, -1);
    }

    /** When a repost is removed, give back the original's reposts_count. */
    private function decrementRepostParentCount(Post $post): void
    {
        if ($post->type !== PostTypeEnum::Repost || ! $post->repost_of_post_id) {
            return;
        }

        Post::query()
            ->whereKey($post->repost_of_post_id)
            ->where('reposts_count', '>', 0)
            ->decrement('reposts_count');
    }

    public function markReadyCounters(Post $post): void
    {
        event(new PostProcessingUpdated($post));
    }

    public function reprocess(Post $post): Post
    {
        if (! $post->videoRaw('original_path')) {
            throw new \InvalidArgumentException('Post has no original media to reprocess.');
        }

        $wasFailed = $post->status === PostStatusEnum::Failed;

        $post->forceFill([
            'status' => PostStatusEnum::Processing,
        ])->save();

        $post->fillVideo([
            'processing_error' => null,
        ]);

        if ($wasFailed && $post->published_at !== null) {
            $this->bumpVideoPostCount((int) $post->user_id, 1);
        }

        ExtractPostPosterJob::dispatch($post->id, true);
        ProcessPostVideoJob::dispatch($post->id);
        event(new PostProcessingUpdated($post->load('video')));

        return $post->fresh(['video']) ?? $post;
    }

    /**
     * Safe ±1 on users.reels_count + posts_count (COALESCE so NULL never sticks).
     */
    private function bumpVideoPostCount(int $userId, int $delta): void
    {
        if ($delta === 0) {
            return;
        }

        if ($delta > 0) {
            User::query()->whereKey($userId)->update([
                'reels_count' => DB::raw('COALESCE(reels_count, 0) + '.abs($delta)),
                'posts_count' => DB::raw('COALESCE(posts_count, 0) + '.abs($delta)),
            ]);

            return;
        }

        User::query()
            ->whereKey($userId)
            ->where('reels_count', '>', 0)
            ->update([
                'reels_count' => DB::raw('COALESCE(reels_count, 0) - '.abs($delta)),
            ]);

        User::query()
            ->whereKey($userId)
            ->where('posts_count', '>', 0)
            ->update([
                'posts_count' => DB::raw('COALESCE(posts_count, 0) - '.abs($delta)),
            ]);
    }

    private function resolveOriginalSize(Post $post): ?int
    {
        $path = $post->videoRaw('original_path');
        if (! $path) {
            return null;
        }

        try {
            $size = MediaDisk::disk()->size($path);

            return is_numeric($size) ? (int) $size : null;
        } catch (\Throwable) {
            return null;
        }
    }
}
