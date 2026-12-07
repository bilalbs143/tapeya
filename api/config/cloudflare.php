<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Cloudflare Zone Analytics (Main Dashboard)
    |--------------------------------------------------------------------------
    |
    | Token needs Analytics Read on the Tapeya zone. Empty token or zone_id
    | disables the integration — dashboard returns configured:false.
    |
    */

    'api_token' => env('CLOUDFLARE_API_TOKEN'),

    'zone_id' => env('CLOUDFLARE_ZONE_ID'),

    'api_base' => env('CLOUDFLARE_API_BASE', 'https://api.cloudflare.com/client/v4'),

    /** Minutes of lookback for the dashboard analytics window (24h). */
    'lookback_minutes' => (int) env('CLOUDFLARE_ANALYTICS_LOOKBACK_MINUTES', 1440),

    /** Cache TTL for successful CF summaries (seconds). */
    'cache_ttl' => (int) env('CLOUDFLARE_ANALYTICS_CACHE_TTL', 600),

];
