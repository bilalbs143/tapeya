<?php

namespace App\Http\Middleware;

use Illuminate\Foundation\Configuration\Middleware;

class AdminOnlyServiceProvider
{
    public static function register(Middleware $middleware): void
    {
        $middleware->alias([
            'admin.only' => AdminOnly::class,
            'admin.full' => AdminFull::class,
            'admin.permission' => EnsureAdminPermission::class,
            'vendor' => EnsureVendor::class,
            'touch.last_active' => TouchLastActive::class,
            'turnstile' => VerifyTurnstileCaptcha::class,
            'auth-register-global' => ThrottleAuthRegisterGlobal::class,
        ]);
    }
}
