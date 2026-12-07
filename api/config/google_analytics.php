<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Google Analytics 4 Data API (Analytics Dashboard)
    |--------------------------------------------------------------------------
    |
    | Numeric GA4 property ID (Admin → Property settings), not the G-XXXX
    | measurement ID. Tapeya Firebase Overview uses property 540016430
    | (URL …/a396640837p540016430/reports/dashboard?r=firebase-overview).
    | Credentials: paste the full service-account JSON into
    | GA4_CREDENTIALS_JSON, or set GA4_CREDENTIALS_PATH to a readable file.
    | Add the service-account email as Viewer on the property
    | (needed for both Core + Realtime Data API reports).
    |
    */

    'property_id' => env('GA4_PROPERTY_ID', '540016430'),

    'credentials_json' => env('GA4_CREDENTIALS_JSON'),

    'credentials_path' => env('GA4_CREDENTIALS_PATH'),

    /** Tapeya Web App stream (https://tapeya.com) on the same property. */
    'web_stream_id' => env('GA4_WEB_STREAM_ID', '15451130120'),

    'web_host' => env('GA4_WEB_HOST', 'tapeya.com'),

    /** Cache TTL for successful historical GA summaries (seconds). */
    'cache_ttl' => (int) env('GA4_ANALYTICS_CACHE_TTL', 600),

    /** Cache TTL for Realtime active-users reports (seconds). Keep short. */
    'realtime_cache_ttl' => (int) env('GA4_REALTIME_CACHE_TTL', 30),

];
