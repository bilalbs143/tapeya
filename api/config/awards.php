<?php

return [
    /*
     * HMAC salt for award vote device keys (docs/FAN_AWARDS_DESIGN.md §7).
     * Separate from APP_KEY. Never rotate while a show is open for voting:
     * rotating lets every device vote again.
     */
    'device_salt' => env('AWARDS_DEVICE_SALT'),

    // Platforms allowed to cast fan votes (X-Platform header). Web browses only.
    // Local testing only, e.g. AWARDS_VOTE_PLATFORMS=ios,android,web. Ignored in production.
    'vote_platforms' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('AWARDS_VOTE_PLATFORMS', 'ios,android')),
    ))),

    // Local testing only: let test-login numbers vote. Ignored in production.
    'allow_test_accounts' => (bool) env('AWARDS_ALLOW_TEST_ACCOUNTS', false),

    // Minimum active nominees in each fan_vote category before voting can open.
    'min_fan_vote_nominees' => 2,
];
