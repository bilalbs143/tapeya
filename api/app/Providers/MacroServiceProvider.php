<?php

namespace App\Providers;

use App\Http\ApiErrorCatalog;
use Illuminate\Routing\ResponseFactory;
use Illuminate\Support\ServiceProvider;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class MacroServiceProvider extends ServiceProvider
{
    /**
     * Registered before any provider boots: the exception handler builds its JSON with these, and a
     * database outage throws while booting. Set on the class, so nothing is resolved this early.
     */
    public function register(): void
    {
        $this->response();
    }

    private function response(): void
    {
        ResponseFactory::macro('success', function ($data = null, ?string $message = null, string $type = 'SUCCESS') {
            $payload = array_filter(
                [
                    'data' => $data,
                    'message' => $message,
                    'type' => $type,
                ],
                fn ($v) => $v !== null
            );

            $status = $type === 'CREATED' ? 201 : 200;

            return response()->json($payload, $status);
        });

        ResponseFactory::macro('failure', function (?string $message = null, string $type = 'BAD_REQUEST', $errors = null) {
            $status = ApiErrorCatalog::statusForType($type);

            $payload = array_filter(
                [
                    'message' => $message,
                    'type' => $type,
                    'errors' => $errors,
                ],
                fn ($v) => $v !== null
            );

            return response()->json($payload, $status);
        });

        ResponseFactory::macro('fromHttpException', function (HttpExceptionInterface $e) {
            return ApiErrorCatalog::jsonFromHttpException($e);
        });

        ResponseFactory::macro('forbidden', function (?string $message = null) {
            return response()->failure($message ?? 'This action is unauthorized.', 'FORBIDDEN');
        });

        ResponseFactory::macro('noContent', function () {
            return response()->noContent();
        });
    }
}
