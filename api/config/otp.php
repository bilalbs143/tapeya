<?php

return [

    /*
    |--------------------------------------------------------------------------
    | OTP lifetime
    |--------------------------------------------------------------------------
    |
    | Codes expire after this many minutes whether or not they are used.
    |
    */
    'ttl_minutes' => (int) env('OTP_TTL_MINUTES', 1),

    /*
    |--------------------------------------------------------------------------
    | Failed verify attempts
    |--------------------------------------------------------------------------
    |
    | After this many wrong guesses the stored code is discarded and the user
    | must request a new OTP.
    |
    */
    'max_attempts' => (int) env('OTP_MAX_ATTEMPTS', 5),

];
