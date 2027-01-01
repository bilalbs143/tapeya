<?php

namespace App\Console\Commands;

use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\Post;
use App\Services\Post\PostService;
use App\Services\Post\ReelPartForwarder;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Throwable;

/**
 * Abandoned reel uploads: shells that never received an original (app killed, user gave up)
 * and multipart temp parts nobody will complete. Clients resume within the 6h session,
 * so 24h idle is safely dead.
 */
class PurgeStaleReelUploadsCommand extends Command
{
    protected $signature = 'posts:purge-stale-uploads {--hours=24 : Idle hours before an upload counts as abandoned} {--dry-run : Report without deleting}';

    protected $description = 'Delete never-finished reel upload shells and stale multipart temp parts';

    public function handle(PostService $posts, ReelPartForwarder $forwarder): int
    {
        $hours = max(6, (int) $this->option('hours'));
        $dryRun = (bool) $this->option('dry-run');
        $cutoff = now()->subHours($hours);

        $shells = 0;
        Post::query()
            ->where('type', PostTypeEnum::Video)
            ->where('status', PostStatusEnum::Uploading)
            ->whereNull('published_at')
            ->where('updated_at', '<', $cutoff)
            ->whereDoesntHave('video', fn ($q) => $q->whereNotNull('original_path'))
            ->orderBy('id')
            ->chunkById(200, function ($chunk) use ($posts, $dryRun, &$shells) {
                foreach ($chunk as $post) {
                    $shells++;
                    if ($dryRun) {
                        continue;
                    }
                    try {
                        $posts->purge($post);
                    } catch (Throwable $e) {
                        report($e);
                    }
                }
            });

        $dirs = 0;
        $root = storage_path('app/tmp/reels-multipart');
        foreach (File::isDirectory($root) ? File::directories($root) : [] as $postDir) {
            foreach (File::directories($postDir) as $uploadDir) {
                if (File::lastModified($uploadDir) >= $cutoff->getTimestamp()) {
                    continue;
                }
                $dirs++;
                if (! $dryRun) {
                    $forwarder->cancel($uploadDir);
                    File::deleteDirectory($uploadDir);
                }
            }
            if (! $dryRun && File::isEmptyDirectory($postDir)) {
                File::deleteDirectory($postDir);
            }
        }

        $verb = $dryRun ? 'Would purge' : 'Purged';
        $this->info("{$verb} {$shells} abandoned reel upload(s) and {$dirs} stale temp upload dir(s).");

        return self::SUCCESS;
    }
}
