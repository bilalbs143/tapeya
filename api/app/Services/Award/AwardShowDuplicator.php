<?php

namespace App\Services\Award;

use App\Enums\Award\AwardSectionTypeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardSponsor;
use App\Support\Media\MediaDisk;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Create a new draft from an edited copy of a show (docs/FAN_AWARDS_DESIGN.md §3). The caller sends the
 * whole new show, so the source only supplies theme, sections and images. Votes, results and status
 * never come across. Images are copied so deleting one show's files never breaks another.
 */
final class AwardShowDuplicator
{
    /** @var list<string> copies made so far, removed again if the show can't be saved */
    private array $copied = [];

    /** @var list<string> what each image that could not be copied belongs to */
    private array $failed = [];

    /**
     * @param  array<string, mixed>  $data  validated AwardDuplicateRequest
     * @return array{show: AwardShow, failed_images: list<string>}
     */
    public function duplicate(AwardShow $source, array $data, ?int $actorId = null): array
    {
        $this->copied = $this->failed = [];
        $source->load(['categories', 'sponsors']);
        $categories = $source->categories->keyBy('id');
        $sponsors = $source->sponsors->keyBy('id');

        try {
            // Storage calls are slow: do them before the transaction, not inside it.
            $cover = $data['copy_cover'] ? $this->copyImage($source->cover_path, 'awards/covers', 'Cover image') : null;
            $stage = $data['copy_stage_artwork'] ? $this->copyImage($source->stage_artwork_path, 'awards/stage', 'Stage artwork') : null;
            $artworks = array_map(fn (array $row) => $row['copy_stage_artwork']
                ? $this->copyImage($categories->get($row['source_id'] ?? 0)?->stage_artwork_path, 'awards/stage', "{$row['title']} artwork")
                : null, $data['categories']);
            $logos = array_map(fn (array $row) => $row['copy_logo']
                ? $this->copyImage($sponsors->get($row['source_id'] ?? 0)?->logo_path, 'awards/sponsors', "{$row['name']} logo")
                : null, $data['sponsors']);

            $show = DB::transaction(function () use ($source, $data, $actorId, $cover, $stage, $artworks, $logos) {
                $show = AwardShow::create([
                    'name' => $data['name'],
                    'slug' => AwardSlug::unique(null, $data['name']),
                    'description' => $data['description'] ?? null,
                    'cover_path' => $cover,
                    'stage_artwork_path' => $stage,
                    'theme' => $data['copy_theme'] ? $source->theme : null,
                    'status' => AwardShowStatusEnum::DRAFT,
                    'voting_opens_at' => $data['voting_opens_at'] ?? null,
                    'voting_closes_at' => $data['voting_closes_at'] ?? null,
                    'sections' => $data['copy_sections'] ? $source->sections : AwardSectionTypeEnum::defaultSections(),
                    'ceremony_enabled' => $data['ceremony_enabled'],
                    'hub_priority' => $data['hub_priority'],
                    'created_by' => $actorId,
                ]);

                $categoryIds = [];
                foreach ($data['categories'] as $i => $row) {
                    $category = AwardCategory::create([
                        'show_id' => $show->id,
                        'title' => $row['title'],
                        'description' => $row['description'] ?? null,
                        'stage_artwork_path' => $artworks[$i],
                        'icon' => $row['icon'] ?? null,
                        'icon_svg' => $row['icon_svg'] ?? null,
                        'color' => $row['color'] ?? null,
                        'decision_mode' => $row['decision_mode'],
                        'sort_order' => $i + 1,
                    ]);
                    $categoryIds[$i] = $category->id;

                    AwardNominee::query()->insert(array_map(fn ($userId, int $n) => [
                        'category_id' => $category->id,
                        'user_id' => (int) $userId,
                        'sort_order' => $n + 1,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ], $row['user_ids'], array_keys($row['user_ids'])));
                }

                foreach ($data['sponsors'] as $i => $row) {
                    AwardSponsor::create([
                        'show_id' => $show->id,
                        'category_id' => isset($row['category_index']) ? $categoryIds[(int) $row['category_index']] : null,
                        'name' => $row['name'],
                        'logo_path' => $logos[$i],
                        'url' => $row['url'] ?? null,
                        'sort_order' => $i + 1,
                    ]);
                }

                return $show;
            });
        } catch (Throwable $e) {
            foreach ($this->copied as $path) {
                rescue(fn () => MediaDisk::delete($path));
            }

            throw $e;
        }

        return ['show' => $show, 'failed_images' => $this->failed];
    }

    private function copyImage(?string $path, string $directory, string $label): ?string
    {
        if ($path === null || $path === '') {
            return null;
        }

        $extension = pathinfo($path, PATHINFO_EXTENSION);
        $target = $directory.'/'.Str::uuid()->toString().($extension !== '' ? '.'.$extension : '');

        try {
            if (MediaDisk::exists($path) && MediaDisk::disk()->copy($path, $target)) {
                return $this->copied[] = $target;
            }
            Log::warning('award duplicate: image is missing', ['path' => $path]);
        } catch (Throwable $e) {
            Log::warning('award duplicate: image copy failed', ['path' => $path, 'error' => $e->getMessage()]);
        }
        $this->failed[] = $label;

        return null;
    }
}
