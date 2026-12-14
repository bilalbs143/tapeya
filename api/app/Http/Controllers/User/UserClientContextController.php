<?php

namespace App\Http\Controllers\User;

use App\Http\Controllers\Controller;
use App\Services\User\ClientContextService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Generic client context sync: platform from the body; region detected from the request IP.
 */
class UserClientContextController extends Controller
{
    public function __construct(
        protected ClientContextService $clientContext
    ) {}

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate(ClientContextService::rules());
        $this->clientContext->apply($request->user(), $validated, $request);

        return response()->success(null, 'Client context updated.');
    }
}
