<?php

namespace App\Http\Controllers\Admin\Ad;

use App\Http\Controllers\Admin\BaseAdminController;
use App\Http\Requests\Admin\Ad\ComposeBrandPostRequest;
use App\Http\Requests\Admin\Ad\StoreBrandPartnerRequest;
use App\Http\Requests\Admin\Ad\UpdateBrandPartnerRequest;
use App\Http\Resources\Admin\Ad\BrandPartnerResource;
use App\Http\Resources\User\PostResource;
use App\Models\BrandPartner;
use App\Services\Ad\AdAuditLogger;
use App\Services\Ad\ComposeBrandPostService;
use Illuminate\Http\JsonResponse;

class BrandPartnerController extends BaseAdminController
{
    public function __construct(
        private readonly AdAuditLogger $auditLogger,
        private readonly ComposeBrandPostService $composeBrandPosts,
    ) {
        parent::__construct(BrandPartner::class, BrandPartnerResource::class, 'brand partner');
    }

    protected function baseQuery()
    {
        return BrandPartner::query()->with('user');
    }

    public function store(StoreBrandPartnerRequest $request): JsonResponse
    {
        $record = $this->model->create($request->validated());
        $record = $this->refresh($record);
        $this->auditLogger->log('brand_partner', (int) $record->id, 'created', $request->user(), null, $record->toArray());

        return $this->success(new BrandPartnerResource($record), 'Brand partner created.', 'CREATED');
    }

    public function show(BrandPartner $brand_partner): JsonResponse
    {
        return $this->_show($brand_partner);
    }

    public function update(UpdateBrandPartnerRequest $request, BrandPartner $brand_partner): JsonResponse
    {
        $before = $brand_partner->toArray();
        $brand_partner = $this->refresh($brand_partner);
        $brand_partner->update($request->validated());
        $brand_partner = $this->refresh($brand_partner);
        $this->auditLogger->log('brand_partner', (int) $brand_partner->id, 'updated', $request->user(), $before, $brand_partner->toArray());

        return $this->success(new BrandPartnerResource($brand_partner), 'Brand partner updated.');
    }

    public function destroy(BrandPartner $brand_partner): JsonResponse
    {
        $this->auditLogger->log('brand_partner', (int) $brand_partner->id, 'deleted', request()->user(), $brand_partner->toArray());

        return $this->_destroy($brand_partner);
    }

    /**
     * Create a sponsored_only post as the brand partner user (text / image upload / video upload).
     */
    public function composePost(ComposeBrandPostRequest $request, BrandPartner $brand_partner): JsonResponse
    {
        $data = $request->validated();
        $post = $this->composeBrandPosts->compose(
            $brand_partner,
            $data,
            $request->file('images')[0] ?? null,
            $request->file('video'),
        );

        $this->auditLogger->log('brand_partner', (int) $brand_partner->id, 'compose_post', $request->user(), null, [
            'post_id' => $post->id,
            'type' => $post->type?->value ?? $data['type'],
        ]);

        return $this->success(new PostResource($post), 'Sponsored post created.', 'CREATED');
    }
}
