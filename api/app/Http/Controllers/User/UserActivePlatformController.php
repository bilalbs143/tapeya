<?php

namespace App\Http\Controllers\User;

use App\Enums\User\ActivePlatformEnum;
use App\Http\Controllers\Controller;
use App\Services\User\ClientContextService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * @deprecated Prefer {@see UserClientContextController} (`PUT /client-context`).
 * Kept as a thin alias for older app builds.
 */
class UserActivePlatformController extends Controller
{
    public function __construct(
        protected ClientContextService $clientContext
    ) {}

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'platform' => ['required', 'string', Rule::in(ActivePlatformEnum::storedValues())],
        ]);

        $this->clientContext->apply($request->user(), $validated, $request);

        return response()->success(null, 'Platform updated.');
    }
}
