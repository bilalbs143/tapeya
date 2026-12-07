<?php

namespace App\Services\Analytics;

/**
 * Turns raw GA4 screen names / page paths into labels a non-technical admin
 * understands ("/live/broadcast/65" → "Watching a Live Broadcast").
 *
 * Numeric path segments are collapsed to ":id" so every broadcast, match or
 * profile page rolls up into one row instead of fifty near-duplicates.
 */
final class ScreenNameFormatter
{
    /** GA placeholders that carry no information. */
    private const IGNORED = ['', '(not set)', '(other)', '(not provided)'];

    /** @var array<string, string> */
    private const LABELS = [
        '/' => 'Home',
        '/you' => 'My Profile',
        '/live' => 'Live Matches',
        '/live/broadcast/:id' => 'Watching a Live Broadcast',
        '/notifications' => 'Notifications',
        '/create/reel' => 'Creating a Reel',
        '/reels' => 'Reels',
        '/reels/:id' => 'Watching Reels',
        '/matches' => 'Matches',
        '/matches/:id' => 'Match Details',
        '/matches/:id/score' => 'Live Scorecard',
        '/tournaments' => 'Tournaments',
        '/tournaments/:id' => 'Tournament Details',
        '/teams/:id' => 'Team Page',
        '/players/:id' => 'Player Profile',
        '/profile/:id' => 'Player Profile',
        '/users/:id' => 'Viewing a Profile',
        '/create' => 'Creating a Post',
        '/search' => 'Search',
        '/shop' => 'Shop',
        '/register' => 'Sign Up',
        '/login' => 'Log In',
        '/settings' => 'Settings',
    ];

    /**
     * @return array{key: string, label: string, path: string}|null null when the value is a GA placeholder
     */
    public static function describe(string $raw): ?array
    {
        $value = trim($raw);
        if (in_array($value, self::IGNORED, true)) {
            return null;
        }

        // Screen class / page title rather than a route — show it as-is.
        if (! str_starts_with($value, '/')) {
            return ['key' => $value, 'label' => $value, 'path' => $value];
        }

        $path = strtok($value, '?#') ?: '/';
        $path = rtrim($path, '/') ?: '/';
        $key = preg_replace('#/\d+(?=/|$)#', '/:id', $path) ?? $path;

        return [
            'key' => $key,
            'label' => self::LABELS[$key] ?? self::fallbackLabel($key),
            'path' => $key,
        ];
    }

    /**
     * Group rows (raw name → count) by friendly label, largest first.
     *
     * @param  array<string, int>  $counts
     * @return list<array{label: string, path: string, count: int}>
     */
    public static function rollUp(array $counts, int $limit): array
    {
        $grouped = [];
        foreach ($counts as $raw => $count) {
            $info = self::describe((string) $raw);
            if ($info === null) {
                continue;
            }
            $grouped[$info['key']] ??= ['label' => $info['label'], 'path' => $info['path'], 'count' => 0];
            $grouped[$info['key']]['count'] += $count;
        }

        $rows = array_values($grouped);
        usort($rows, fn (array $a, array $b) => $b['count'] <=> $a['count']);

        return array_slice($rows, 0, $limit);
    }

    private static function fallbackLabel(string $key): string
    {
        $segments = array_filter(
            explode('/', $key),
            fn (string $segment) => $segment !== '' && $segment !== ':id'
        );

        if ($segments === []) {
            return 'Home';
        }

        return implode(' › ', array_map(
            fn (string $segment) => ucwords(str_replace(['-', '_'], ' ', $segment)),
            $segments
        ));
    }
}
