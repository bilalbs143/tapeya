<?php

namespace App\Console\Commands;

use App\Enums\Post\PostStatusEnum;
use App\Enums\Post\PostTypeEnum;
use App\Models\Post;
use App\Services\Post\PostService;
use App\Support\Media\MediaDisk;
use Illuminate\Console\Command;

class RecoverStuckVideosCommand extends Command
{
    protected $signature = 'posts:recover-stuck-videos
                            {--hours=3 : Only videos untouched for this long}
                            {--post=* : Only these post ids, however recent}
                            {--dry-run : Show what would happen without changing anything}';

    protected $description = 'Restore, re-encode or fail videos left on processing after their job died';

    public function handle(PostService $posts): int
    {
        $ids = array_filter((array) $this->option('post'));

        $stuck = Post::query()
            ->where('type', PostTypeEnum::Video)
            ->where('status', PostStatusEnum::Processing)
            ->when(
                $ids !== [],
                fn ($query) => $query->whereKey($ids),
                fn ($query) => $query->where('updated_at', '<', now()->subHours(max(1, (int) $this->option('hours')))),
            )
            ->with('video')
            ->orderBy('id')
            ->get();

        foreach ($stuck as $post) {
            $action = match (true) {
                $this->exists($post, 'hls_master_path') => 'restore',
                $this->exists($post, 'original_path') => 're-encode',
                default => 'fail',
            };

            if (! $this->option('dry-run')) {
                match ($action) {
                    'restore' => $posts->restoreIfPlayable($post),
                    're-encode' => $posts->reprocess($post),
                    'fail' => $posts->markFailed($post, 'Original video file is missing.'),
                };
            }

            $this->line("#{$post->id} ({$post->created_at?->toDateString()}): {$action}");
        }

        $this->info($stuck->count().' stuck video(s)'.($this->option('dry-run') ? ', nothing changed.' : ' handled.'));

        return self::SUCCESS;
    }

    private function exists(Post $post, string $column): bool
    {
        $path = $post->videoRaw($column);

        return filled($path) && MediaDisk::exists((string) $path);
    }
}
