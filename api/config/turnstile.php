<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Cloudflare Turnstile
    |--------------------------------------------------------------------------
    |
    | Invisible CAPTCHA for public auth (register / request-otp). When
    | `secret_key` is empty, verification is skipped (local / CI). Set the
    | secret in staging/production only after the rewrite client ships auth —
    | enabling it breaks legacy app/ which does not send captcha_token.
    |
    | Client site key: VITE_TURNSTILE_SITE_KEY (not stored here).
    |
    */

    'secret_key' => env('TURNSTILE_SECRET_KEY'),

    'verify_url' => 'https://challenges.cloudflare.com/turnstile/v0/siteverify',

];
