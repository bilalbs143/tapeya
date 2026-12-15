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

    /*
    |--------------------------------------------------------------------------
    | Allowed hostnames (from siteverify `hostname`)
    |--------------------------------------------------------------------------
    |
    | Comma-separated. Rejects tokens minted on unexpected origins. Include
    | `localhost` while Capacitor uses https://localhost for the WebView.
    | Empty list skips the hostname check (not recommended).
    |
    */
    'allowed_hostnames' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env(
            'TURNSTILE_ALLOWED_HOSTNAMES',
            'tapeya.com,www.tapeya.com,dev.tapeya.com,localhost'
        )),
    ))),

];
