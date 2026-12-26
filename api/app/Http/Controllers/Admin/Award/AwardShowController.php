<?php

namespace App\Http\Controllers\Admin\Award;

use App\Enums\Award\AwardSectionTypeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Http\Controllers\Admin\BaseAdminController;
use App\Http\Requests\Admin\Award\AwardDuplicateRequest;
use App\Http\Requests\Admin\Award\AwardShowRequest;
use App\Http\Requests\Admin\Award\AwardTransitionRequest;
use App\Http\Resources\Admin\Award\AwardShowResource;
use App\Models\AwardShow;
use App\Services\Award\AwardEditPolicy;
use App\Services\Award\AwardRuleException;
use App\Services\Award\AwardShowDuplicator;
use App\Services\Award\AwardShowStateMachine;
use App\Services\Award\AwardSlug;
use App\Services\Award\AwardTallyService;
use App\Support\Media\MediaDisk;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * Fan Awards shows: CRUD, duplicate, status transitions (docs/FAN_AWARDS_DESIGN.md §8–9).
 */
class AwardShowController extends BaseAdminController
{
    public function __construct(
        private readonly AwardEditPolicy $policy,
        private readonly AwardShowStateMachine $machine,
    ) {
        parent::__construct(AwardShow::class, AwardShowResource::class, 'award show');
    }

    protected function baseQuery()
    {
        return AwardShow::query()->withCount('categories');
    }

    public function show(AwardShow $show): JsonResponse
    {
        return $this->success(AwardShowResource::detail($show));
    }

    public function store(AwardShowRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['slug'] = AwardSlug::unique($data['slug'] ?? null, $data['name']);
        $data['status'] = AwardShowStatusEnum::DRAFT->value;
        $data['sections'] = $data['sections'] ?? AwardSectionTypeEnum::defaultSections();
        $data['created_by'] = $request->user()?->id;

        $show = AwardShow::create($data);

        return $this->success(AwardShowResource::detail($show), 'Show created.', 'CREATED');
    }

    public function update(AwardShowRequest $request, AwardShow $show): JsonResponse
    {
        $data = $request->validated();

        if (array_key_exists('slug', $data)) {
            if ($data['slug'] !== $show->slug && $show->status !== AwardShowStatusEnum::DRAFT) {
                throw new AwardRuleException('The link can only change while the show is a draft.');
            }
            $data['slug'] = AwardSlug::unique($data['slug'], $data['name'] ?? $show->name, $show->id);
        }

        if (array_key_exists('ceremony_enabled', $data)
            && (bool) $data['ceremony_enabled'] !== (bool) $show->ceremony_enabled
            && $show->status->hasResults()) {
            throw new AwardRuleException('Ceremony cannot be switched after results are announced.');
        }

        $show->update($data);

        return $this->success(AwardShowResource::detail($show), 'Show updated.');
    }

    public function destroy(AwardShow $show): JsonResponse
    {
        $this->policy->assertCanDelete($show);

        $paths = array_filter([
            $show->cover_path,
            $show->stage_artwork_path,
            ...$show->categories()->pluck('stage_artwork_path')->all(),
            ...$show->sponsors()->pluck('logo_path')->all(),
        ]);
        DB::transaction(fn () => $show->delete());
        foreach ($paths as $path) {
            MediaDisk::delete($path);
        }

        return $this->noContent();
    }

    public function duplicate(AwardDuplicateRequest $request, AwardShow $show, AwardShowDuplicator $duplicator): JsonResponse
    {
        $result = $duplicator->duplicate($show, $request->validated(), $request->user()?->id);

        return $this->success([
            ...AwardShowResource::detail($result['show'])->resolve($request),
            // Ops must hear about these: the new show is saved without them.
            'failed_images' => $result['failed_images'],
        ], 'Show duplicated.', 'CREATED');
    }

    public function transition(AwardTransitionRequest $request, AwardShow $show): JsonResponse
    {
        $target = AwardShowStatusEnum::from($request->validated('status'));
        $updated = $this->machine->transition($show, $target, $request->validated('winners', []));

        return $this->success(AwardShowResource::detail($updated), "Show is now {$target->label()}.");
    }

    public function tallies(AwardShow $show, AwardTallyService $tallies): JsonResponse
    {
        return $this->success([
            'show_id' => $show->id,
            'status' => $show->status->value,
            'categories' => $tallies->liveReport($show),
        ]);
    }

    public function revealNext(AwardShow $show): JsonResponse
    {
        $category = $this->machine->revealNext($show);

        return $this->success(AwardShowResource::detail($show), "Revealed \"{$category->title}\".");
    }
}
