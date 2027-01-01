<?php

namespace App\Services\Post;

use App\Support\Media\MediaDisk;
use App\Support\Post\PostVideoFormats;
use Aws\S3\S3ClientInterface;
use Illuminate\Filesystem\AwsS3V3Adapter;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * Copies reel parts to B2 while the phone is still sending the others, so the user does not wait for
 * the whole video to be copied at the end.
 *
 * Only a head start: the parts stay on our disk, and whenever this cannot finish, {@see finish()}
 * returns null and the caller stores the video itself.
 *
 * Kept next to the parts: `remote.json` (the B2 upload) and `sent_00001` (what B2 holds for part 1).
 */
class ReelPartForwarder
{
    /** B2 accepts nothing smaller, except as the last part. A shorter first part is the whole video. */
    private const MIN_PART_BYTES = 5 * 1024 * 1024;

    /** Runs after the response was sent, so it must never throw. */
    public function sendReceived(int $postId, string $dir, int $partNumber): void
    {
        // The video type is read from part 1. Parts that arrive before it are sent along with it.
        $first = $dir.'/part_00001';
        if (! $this->disk() || ! is_file($first) || filesize($first) < self::MIN_PART_BYTES) {
            return;
        }

        try {
            $remote = $this->locked($dir.'/remote.lock', fn () => $this->remote($dir) ?? $this->open($postId, $dir));
            $ready = $partNumber === 1 ? '/part_*' : '/part_'.str_pad((string) $partNumber, 5, '0', STR_PAD_LEFT);
            foreach (glob($dir.$ready) ?: [] as $path) {
                $this->send($remote, $path, wait: false);
            }
        } catch (Throwable $e) {
            $this->warn('Reel part not sent ahead', $dir, $e);
        }
    }

    /**
     * Sends what is still missing and closes the B2 upload.
     *
     * @param  array<int, string>  $parts  part number => file, in order
     * @param  callable(): void  $keepLock  called before each part, as a long video can outlast the caller's lock
     * @return string|null the stored key, or null when the caller has to store the video itself
     */
    public function finish(string $dir, array $parts, callable $keepLock): ?string
    {
        try {
            $remote = $this->locked($dir.'/remote.lock', fn () => $this->remote($dir));
            if (! $remote) {
                return null;
            }

            $sent = [];
            foreach ($parts as $number => $path) {
                $keepLock();
                $sent[] = ['PartNumber' => $number, 'ETag' => $this->send($remote, $path, wait: true)];
            }

            $keepLock();
            try {
                $this->client()->completeMultipartUpload([
                    ...$this->target($remote),
                    'MultipartUpload' => ['Parts' => $sent],
                    '@http' => ['connect_timeout' => 5, 'timeout' => 120],
                ]);
            } catch (Throwable $e) {
                // Only the answer may be lost. The key is ours alone, so if it exists the video is stored.
                if (! MediaDisk::exists($remote['key'])) {
                    throw $e;
                }
            }
            @unlink($dir.'/remote.json');

            return $remote['key'];
        } catch (Throwable $e) {
            $this->warn('Reel parts could not be joined on storage; storing the whole video', $dir, $e);

            return null;
        }
    }

    /** B2 charges for the parts of an unfinished upload until it is cancelled. */
    public function cancel(string $dir): void
    {
        if (! is_file($dir.'/remote.json')) {
            return;
        }

        try {
            if ($remote = $this->locked($dir.'/remote.lock', fn () => $this->remote($dir))) {
                $this->client()->abortMultipartUpload($this->target($remote));
            }
        } catch (Throwable $e) {
            $this->warn('Unfinished reel upload not cancelled on storage', $dir, $e);
        }
    }

    /**
     * @param  array{key: string, upload_id: string}  $remote
     * @return string|null B2's tag for the part, or null when another request is sending it and we do not wait
     */
    private function send(array $remote, string $path, bool $wait): ?string
    {
        $marker = str_replace('/part_', '/sent_', $path);

        return $this->locked($marker.'.lock', function () use ($remote, $path, $marker) {
            // Compared by content: the phone may have sent the part again since.
            $hash = md5_file($path);
            [$sentHash, $tag] = explode(' ', (string) @file_get_contents($marker), 2) + ['', ''];
            if ($tag !== '' && $sentHash === $hash) {
                return $tag;
            }

            $tag = (string) $this->client()->uploadPart([
                ...$this->target($remote),
                'PartNumber' => (int) Str::afterLast($path, '_'),
                'SourceFile' => $path,
                '@http' => ['connect_timeout' => 5, 'timeout' => 60],
                '@retries' => 1,
            ])['ETag'];
            file_put_contents($marker, $hash.' '.$tag);

            return $tag;
        }, $wait);
    }

    /** @return array{key: string, upload_id: string}|null */
    private function remote(string $dir): ?array
    {
        $file = $dir.'/remote.json';

        return is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
    }

    /** @return array{key: string, upload_id: string} */
    private function open(int $postId, string $dir): array
    {
        $extension = PostVideoFormats::resolveExtension($dir.'/part_00001');
        $remote = ['key' => PostMultipartUploadService::originalKey($postId, $extension), 'upload_id' => ''];
        $options = MediaDisk::writeOptions(['ContentType' => PostVideoFormats::contentTypeForExtension($extension)]);
        $target = array_diff_key($this->target($remote), ['UploadId' => null]);

        $remote['upload_id'] = (string) $this->client()->createMultipartUpload([...$target, ...$options])['UploadId'];

        if (@file_put_contents($dir.'/remote.json', json_encode($remote)) === false) {
            // The upload was abandoned meanwhile and its folder is gone.
            $this->client()->abortMultipartUpload($this->target($remote));
            throw new RuntimeException('Upload folder is gone.');
        }

        return $remote;
    }

    /**
     * @param  array{key: string, upload_id: string}  $remote
     * @return array{Bucket: string, Key: string, UploadId: string}
     */
    private function target(array $remote): array
    {
        $disk = $this->disk();

        return [
            'Bucket' => $disk->getConfig()['bucket'],
            'Key' => $disk->path($remote['key']),
            'UploadId' => $remote['upload_id'],
        ];
    }

    /** One request at a time per file, across PHP workers. Null when it is taken and we do not wait. */
    private function locked(string $file, callable $work, bool $wait = true): mixed
    {
        $handle = @fopen($file, 'c');
        if ($handle === false) {
            throw new RuntimeException('Upload folder is gone.');
        }

        try {
            return flock($handle, $wait ? LOCK_EX : LOCK_EX | LOCK_NB) ? $work() : null;
        } finally {
            fclose($handle);
        }
    }

    private function disk(): ?AwsS3V3Adapter
    {
        $disk = MediaDisk::disk();

        return $disk instanceof AwsS3V3Adapter ? $disk : null;
    }

    private function client(): S3ClientInterface
    {
        return $this->disk()->getClient();
    }

    private function warn(string $message, string $dir, Throwable $e): void
    {
        Log::warning($message, ['upload' => Str::after($dir, 'reels-multipart/'), 'error' => $e->getMessage()]);
    }
}
