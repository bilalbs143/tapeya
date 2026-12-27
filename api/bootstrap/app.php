<?php

use App\Exceptions\OtpSmsDeliveryException;
use App\Http\Middleware\AdminOnlyServiceProvider;
use App\Support\Media\MediaWriteException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withBroadcasting(
        __DIR__.'/../routes/channels.php',
        [
            'middleware' => ['api', 'auth:api'],
        ],
    )
    ->withMiddleware(function (Middleware $middleware): void {
        AdminOnlyServiceProvider::register($middleware);

        // Named limiter `api` in AppServiceProvider. Uses CACHE_STORE (redis in prod, array in PHPUnit).
        $middleware->throttleApi('api');

        // There is no login page to send guests to; the handler below answers 401 instead.
        $middleware->redirectGuestsTo(fn () => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->render(function (ValidationException $e, $request) {
            if ($request->expectsJson()) {
                $errors = $e->errors();
                $first = collect($errors)->flatten()->first();

                return response()->failure(
                    is_string($first) && $first !== '' ? $first : $e->getMessage(),
                    'VALIDATION_ERROR',
                    $errors
                );
            }
        });

        $exceptions->render(function (AuthenticationException $e) {
            return response()->failure($e->getMessage(), 'UNAUTHORIZED');
        });

        $exceptions->render(function (OtpSmsDeliveryException $e, $request) {
            if ($request->expectsJson()) {
                return response()->failure(
                    $e->getMessage(),
                    'SERVICE_UNAVAILABLE'
                );
            }
        });

        $exceptions->render(function (MediaWriteException $e, $request) {
            if ($request->expectsJson()) {
                return response()->failure(
                    $e->getMessage(),
                    'UPLOAD_FAILED'
                );
            }
        });

        $exceptions->render(function (HttpExceptionInterface $e, $request) {
            if ($request->expectsJson()) {
                return response()->fromHttpException($e);
            }
        });

        $exceptions->render(function (Throwable $e, $request) {
            if ($request->expectsJson()) {
                return response()->failure(
                    config('app.debug') ? $e->getMessage() : 'Server error.',
                    'SERVER_ERROR'
                );
            }
        });
    })->create();
