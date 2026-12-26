<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Jobs\OptimizeDramaEpisodeVideoJob;
use App\Models\TournamentInterestSubmission;
use App\Support\Media\MediaDisk;
use App\Support\MediaRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Generic media-management controller.
 *
 * POST   /admin/media/{type}/{id}/{field}  — upload/replace
 * DELETE /admin/media/{type}/{id}/{field}  — delete
 *
 * All recognised types and fields are declared in {@see MediaRegistry}.
 * Interest-submission custom file fields also resolve dynamically from the campaign.
 */
class MediaController extends Controller
{
    use BaseControllerTrait;

    /**
     * Upload (or replace) a media field on any registered model.
     *
     * Single-file: multipart body key "file"
     * Multiple:    multipart body key "files[]"
     */
    public function upload(Request $request, string $type, int $id, string $field): JsonResponse
    {
        abort_if(MediaRegistry::needsFullAdmin($type) && ! $request->user()->isAdmin(), 403, 'Forbidden');

        try {
            [$record, $config] = MediaRegistry::resolve($type, $id, $field);
        } catch (\InvalidArgumentException $e) {
            return $this->notFound($e->getMessage());
        }

        $multiple = $config['multiple'] ?? false;

        if ($multiple) {
            $request->validate([
                'files' => ['required', 'array', 'min:1'],
                'files.*' => ['image', 'max:5120'],
            ]);

            $relation = $config['relation'];
            $pathCol = $config['relation_path_col'];
            $sortOrder = $record->$relation()->count();
            $results = [];

            foreach ($request->file('files', []) as $file) {
                $path = MediaDisk::storeUploaded($file, $config['dir']);
                $pivot = $record->$relation()->create([
                    $pathCol => $path,
                    'sort_order' => $sortOrder++,
                ]);
                $results[] = [
                    'id' => $pivot->id,
                    'url' => MediaDisk::url($path),
                ];
            }

            return $this->success(['images' => $results]);
        }

        // Single-file replacement
        $fileRules = $config['file_rules'] ?? ['required', 'image', 'max:5120'];
        $request->validate(['file' => $fileRules]);

        $isCustomAnswer = ($config['storage'] ?? null) === 'custom_answers';

        if ($isCustomAnswer && $record instanceof TournamentInterestSubmission) {
            $oldPath = $record->customAnswerPath($field);
            if ($oldPath) {
                MediaDisk::delete($oldPath);
            }
            $path = MediaDisk::storeUploaded($request->file('file'), $config['dir']);
            $record->setCustomAnswerPath($field, $path);

            return $this->success(['url' => MediaDisk::url($path)]);
        }

        $column = $config['column'];
        $oldPath = $record->getRawOriginal($column);

        if ($oldPath) {
            MediaDisk::delete($oldPath);
        }

        $path = MediaDisk::storeUploaded($request->file('file'), $config['dir']);
        $record->update([$column => $path]);

        if ($type === 'drama-episode' && $field === 'video') {
            OptimizeDramaEpisodeVideoJob::dispatch($record->id);
        }

        return $this->success(['url' => MediaDisk::url($path)]);
    }

    /**
     * Delete a media field from any registered model.
     *
     * Multiple (e.g. product images): pass JSON body {"url": "..."} to
     * identify which image to remove by its full storage URL.
     */
    public function delete(Request $request, string $type, int $id, string $field): JsonResponse
    {
        abort_if(MediaRegistry::needsFullAdmin($type) && ! $request->user()->isAdmin(), 403, 'Forbidden');

        try {
            [$record, $config] = MediaRegistry::resolve($type, $id, $field);
        } catch (\InvalidArgumentException $e) {
            return $this->notFound($e->getMessage());
        }

        $multiple = $config['multiple'] ?? false;

        if ($multiple) {
            $request->validate(['url' => ['required', 'string']]);

            $relation = $config['relation'];
            $pathCol = $config['relation_path_col'];
            $url = $request->input('url');

            $target = $record->$relation()->get()->first(
                fn ($img) => MediaDisk::url($img->$pathCol) === $url
            );

            if (! $target) {
                return $this->notFound('Image not found.');
            }

            MediaDisk::delete($target->$pathCol);
            $target->delete();

            return $this->noContent();
        }

        if (($config['storage'] ?? null) === 'custom_answers' && $record instanceof TournamentInterestSubmission) {
            $oldPath = $record->customAnswerPath($field);
            if ($oldPath) {
                MediaDisk::delete($oldPath);
            }
            $record->setCustomAnswerPath($field, null);

            return $this->noContent();
        }

        // Single-file removal
        $column = $config['column'];
        $path = $record->getRawOriginal($column);

        if ($path) {
            MediaDisk::delete($path);
        }

        $record->update([$column => null]);

        return $this->noContent();
    }
}
