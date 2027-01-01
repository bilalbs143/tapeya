<?php

namespace App\Services\Post;

use App\Enums\Post\PostStatusEnum;
use App\Models\Post;
use App\Settings\PostsSettings;
use App\Support\Media\MediaDisk;
use App\Support\Media\MediaWriteException;
use App\Support\Post\PostVideoFormats;
use Illuminate\Cache\Lock;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Chunked upload for reel originals (assembles parts, stores as original_path).
 *
 * Mobile clients lose connections mid-request, so every step is safe to retry:
 * - part: same part_number overwrites the stored part. Parts may arrive together and in any order:
 *   the files on disk are the list of received parts, so two requests cannot overwrite each other's entry.
 * - complete: once the original is stored, a repeat returns the same reel (a lost
 *   200 must never look like a failure — the client used to delete finished reels).
 *   Concurrent completes for one reel are serialized; the loser gets 409 UPLOAD_IN_PROGRESS.
 * - status: lets a client resume and only re-send missing parts.
 */
class PostMultipartUploadService
{
    /** How long a complete holds the lock without a sign of life. {@see keepLock()} starts it again. */
    private const COMPLETE_LOCK_SECONDS = 900;

    /** Backoff between B2 write attempts on transient storage errors. */
    private const STORAGE_RETRY_DELAYS_MS = [1000, 3000];

    public function __construct(
        private readonly PostsSettings $settings,
        private readonly ReelPartForwarder $forwarder,
    ) {}

    public static function originalKey(int $postId, string $extension): string
    {
        return 'posts/videos/original/'.$postId.'/'.Str::uuid().'.'.$extension;
    }

    /**
     * @return array{upload_id: string, part_size: int, max_parts: int|null}
     */
    public function initiate(Post $post): array
    {
        // Not while a complete is still storing the upload we are about to throw away.
        $lock = $this->completeLock($post->id);
        if (! $lock->get()) {
            throw $this->inProgress();
        }

        try {
            $post->refresh();
            if ($post->videoRaw('original_path')) {
                throw ValidationException::withMessages([
                    'reel' => ['Original already uploaded.'],
                ]);
            }

            // A new upload replaces an expired one, here and on B2.
            foreach (glob($this->tmpDir($post->id, '*'), GLOB_ONLYDIR) ?: [] as $dir) {
                $this->cleanupDir($dir);
            }
        } finally {
            $lock->release();
        }

        $uploadId = (string) Str::uuid();
        $partSize = $this->settings->multipartPartSizeBytes();
        $maxParts = $this->settings->multipartMaxParts;

        Cache::put($this->cacheKey($post->id, $uploadId), [
            'post_id' => $post->id,
            'created_at' => now()->toIso8601String(),
        ], now()->addHours(6));

        return [
            'upload_id' => $uploadId,
            'part_size' => $partSize,
            'max_parts' => $maxParts > 0 ? $maxParts : null,
        ];
    }

    /**
     * Resume support: which parts the server already holds for this upload.
     *
     * @return array{upload_id: string, session_valid: bool, completed: bool, received_parts: list<int>}
     */
    public function status(Post $post, string $uploadId): array
    {
        $completed = (bool) $post->videoRaw('original_path');
        $state = Cache::get($this->cacheKey($post->id, $uploadId));
        $valid = is_array($state) && (int) ($state['post_id'] ?? 0) === $post->id;

        return [
            'upload_id' => $uploadId,
            'session_valid' => $valid,
            'completed' => $completed,
            'received_parts' => $valid ? array_keys($this->storedParts($post->id, $uploadId)) : [],
        ];
    }

    /**
     * @return array{part_number: int, received: int}
     */
    public function storePart(Post $post, string $uploadId, int $partNumber, UploadedFile $file): array
    {
        // Phone often hangs up after the body arrives — finish writing so resume can skip this part.
        ignore_user_abort(true);

        $state = $this->requireState($post->id, $uploadId);
        $maxParts = $this->settings->multipartMaxParts;

        if ($partNumber < 1 || ($maxParts > 0 && $partNumber > $maxParts)) {
            throw ValidationException::withMessages([
                'part_number' => [$maxParts > 0
                    ? "Part number must be between 1 and {$maxParts}."
                    : 'Part number must be at least 1.'],
            ]);
        }

        $tmpDir = $this->tmpDir($post->id, $uploadId);
        // Silenced: another part may create it at the same moment, and Laravel would throw on that warning.
        if (! is_dir($tmpDir) && ! @mkdir($tmpDir, 0755, true) && ! is_dir($tmpDir)) {
            throw ValidationException::withMessages([
                'upload' => ['Could not create temporary upload directory.'],
            ]);
        }

        // Renamed into place, so a half-written part never counts as received.
        $incoming = $tmpDir.'/incoming_'.Str::random(16);
        $partPath = $tmpDir.'/part_'.str_pad((string) $partNumber, 5, '0', STR_PAD_LEFT);
        if (! copy($file->getRealPath(), $incoming) || ! rename($incoming, $partPath)) {
            throw ValidationException::withMessages([
                'file' => ['Could not store upload part.'],
            ]);
        }

        Cache::put($this->cacheKey($post->id, $uploadId), $state, now()->addHours(6));

        return [
            'part_number' => $partNumber,
            'received' => count($this->storedParts($post->id, $uploadId)),
        ];
    }

    /** Head start for {@see complete()}. Call it after the phone has its answer. */
    public function forwardPart(Post $post, string $uploadId, int $partNumber): void
    {
        $this->forwarder->sendReceived($post->id, $this->tmpDir($post->id, $uploadId), $partNumber);
    }

    public function complete(
        Post $post,
        string $uploadId,
        int $totalParts,
        ?string $clientFilename = null,
        ?string $clientContentType = null,
    ): Post {
        // The phone often drops the connection while we write to storage. Finish anyway:
        // the client's retry then gets the finished reel instead of a half-done one.
        ignore_user_abort(true);

        $lock = $this->completeLock($post->id);
        if (! $lock->get()) {
            throw $this->inProgress();
        }

        try {
            $post->refresh();
            if ($post->videoRaw('original_path')) {
                return $this->finishAlreadyStored($post, $uploadId);
            }

            return $this->assembleAndStore($lock, $post, $uploadId, $totalParts, $clientFilename, $clientContentType);
        } finally {
            $lock->release();
        }
    }

    public function abort(Post $post, string $uploadId): void
    {
        // Never pull parts out from under a running complete.
        $lock = $this->completeLock($post->id);
        if (! $lock->get()) {
            throw $this->inProgress();
        }

        try {
            Cache::forget($this->cacheKey($post->id, $uploadId));
            $this->cleanupDir($this->tmpDir($post->id, $uploadId));
        } finally {
            $lock->release();
        }
    }

    /**
     * Repeat complete after the original was stored (lost response, or a retry racing a finished one).
     */
    private function finishAlreadyStored(Post $post, string $uploadId): Post
    {
        // Stored but the publish step did not run (crash between the two) — run it now.
        if ($post->status === PostStatusEnum::Uploading) {
            app(PostService::class)->markOriginalUploaded($post);
        }

        Cache::forget($this->cacheKey($post->id, $uploadId));
        $this->cleanupDir($this->tmpDir($post->id, $uploadId));

        return $post->fresh(['video']) ?? $post;
    }

    private function assembleAndStore(
        Lock $lock,
        Post $post,
        string $uploadId,
        int $totalParts,
        ?string $clientFilename,
        ?string $clientContentType,
    ): Post {
        $this->requireState($post->id, $uploadId);
        $parts = $this->storedParts($post->id, $uploadId);

        if (count($parts) !== $totalParts || array_keys($parts) !== range(1, $totalParts)) {
            throw ValidationException::withMessages([
                'total_parts' => ['Not all parts have been uploaded yet.'],
            ]);
        }

        $maxMb = $this->settings->maxUploadMb;
        if ($maxMb > 0 && array_sum(array_map('filesize', $parts)) > $maxMb * 1024 * 1024) {
            throw ValidationException::withMessages([
                'file' => ["Video must be at most {$maxMb} MB."],
            ]);
        }

        // The first bytes tell what the file is.
        PostVideoFormats::assertLooksLikeVideo($parts[1]);

        $tmpDir = $this->tmpDir($post->id, $uploadId);
        $key = $this->forwarder->finish($tmpDir, $parts, fn () => $this->keepLock($lock));
        if ($key === null) {
            $this->keepLock($lock);
            $key = $this->storeAssembled($post->id, $tmpDir, $parts, $clientFilename, $clientContentType);
        }

        $post->fillVideo(['original_path' => $key]);
        app(PostService::class)->markOriginalUploaded($post);

        Cache::forget($this->cacheKey($post->id, $uploadId));
        $this->cleanupDir($tmpDir);

        return $post->fresh(['video']) ?? $post;
    }

    /**
     * Joins the parts here and stores the video in one go.
     *
     * @param  array<int, string>  $parts
     */
    private function storeAssembled(
        int $postId,
        string $tmpDir,
        array $parts,
        ?string $clientFilename,
        ?string $clientContentType,
    ): string {
        $assembled = $tmpDir.'/assembled.bin';
        $out = fopen($assembled, 'wb');
        if ($out === false) {
            throw ValidationException::withMessages([
                'upload' => ['Could not assemble upload.'],
            ]);
        }

        try {
            foreach ($parts as $partFile) {
                $in = fopen($partFile, 'rb');
                if ($in === false) {
                    throw ValidationException::withMessages([
                        'upload' => ['Could not read uploaded part.'],
                    ]);
                }
                stream_copy_to_stream($in, $out);
                fclose($in);
            }
        } finally {
            fclose($out);
        }

        $extension = PostVideoFormats::resolveExtension($assembled, $clientFilename, $clientContentType);
        $key = self::originalKey($postId, $extension);
        // MediaWriteException after retries → global UPLOAD_FAILED (503); the client retries
        // complete and the parts are still here.
        $this->putWithRetry($key, $assembled, PostVideoFormats::contentTypeForExtension($extension), $postId);

        return $key;
    }

    /**
     * @return array<int, string> part number => file, in order
     */
    private function storedParts(int $postId, string $uploadId): array
    {
        $parts = [];
        foreach (glob($this->tmpDir($postId, $uploadId).'/part_*') ?: [] as $path) {
            $parts[(int) Str::afterLast($path, '_')] = $path;
        }
        ksort($parts);

        return $parts;
    }

    /**
     * B2 occasionally answers InternalError mid-write; a fresh attempt usually succeeds.
     */
    private function putWithRetry(string $key, string $path, string $contentType, int $postId): void
    {
        $delays = self::STORAGE_RETRY_DELAYS_MS;

        for ($attempt = 1; ; $attempt++) {
            $stream = fopen($path, 'rb');
            if ($stream === false) {
                throw new MediaWriteException('Media upload failed: could not reopen assembled file.');
            }

            try {
                MediaDisk::put($key, $stream, ['ContentType' => $contentType]);

                return;
            } catch (MediaWriteException $e) {
                if ($attempt > count($delays)) {
                    throw $e;
                }
                Log::warning('Reel original write failed; retrying', [
                    'post_id' => $postId,
                    'attempt' => $attempt,
                    'error' => $e->getPrevious()?->getMessage() ?? $e->getMessage(),
                ]);
                usleep($delays[$attempt - 1] * 1000);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }
    }

    /**
     * @return array{post_id: int, created_at?: string}
     */
    private function requireState(int $postId, string $uploadId): array
    {
        $state = Cache::get($this->cacheKey($postId, $uploadId));
        if (! is_array($state) || (int) ($state['post_id'] ?? 0) !== $postId) {
            $message = 'Upload session expired or invalid.';

            throw new HttpResponseException(
                response()->failure($message, 'UPLOAD_SESSION_EXPIRED', ['upload_id' => [$message]])
            );
        }

        return $state;
    }

    private function inProgress(): HttpResponseException
    {
        return new HttpResponseException(
            response()->failure('Your reel is still being saved. Please wait a moment.', 'UPLOAD_IN_PROGRESS')
        );
    }

    /** Storing a long video may take longer than the lock lasts, and a second complete must not start meanwhile. */
    private function keepLock(Lock $lock): void
    {
        if (! $lock->refresh()) {
            throw $this->inProgress();
        }
    }

    private function completeLock(int $postId): Lock
    {
        return Cache::lock("reel:multipart:complete:{$postId}", self::COMPLETE_LOCK_SECONDS);
    }

    private function cacheKey(int $postId, string $uploadId): string
    {
        return "reel:multipart:{$postId}:{$uploadId}";
    }

    private function tmpDir(int $postId, string $uploadId): string
    {
        return storage_path('app/tmp/reels-multipart/'.$postId.'/'.$uploadId);
    }

    private function cleanupDir(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }

        $this->forwarder->cancel($dir);
        File::deleteDirectory($dir);
        $parent = dirname($dir);
        if (is_dir($parent)) {
            @rmdir($parent);
        }
    }
}
