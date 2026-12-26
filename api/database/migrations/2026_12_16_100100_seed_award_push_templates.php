<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Fan Awards push templates (voting open, results announced). Ops can edit copy in the
 * backoffice Push Templates page afterwards. Mirrors PushNotificationTemplateSeeder.
 */
return new class extends Migration
{
    private const TEMPLATES = [
        [
            'key' => 'award_voting_open',
            'name' => 'Fan Awards Voting Open',
            'title_template' => 'Voting is open: {{show_name}}',
            'body_template' => 'Pick your favourites in every category. One vote each, so choose well.',
            'available_variables' => ['show_name', 'show_slug', 'deep_link'],
        ],
        [
            'key' => 'award_results_announced',
            'name' => 'Fan Awards Results Announced',
            'title_template' => '{{show_name}}: the winners are in',
            'body_template' => 'See who the fans picked in every category.',
            'available_variables' => ['show_name', 'show_slug', 'deep_link'],
        ],
    ];

    public function up(): void
    {
        if (! Schema::hasTable('push_notification_templates')) {
            return;
        }

        foreach (self::TEMPLATES as $template) {
            if (DB::table('push_notification_templates')->where('key', $template['key'])->exists()) {
                continue;
            }
            DB::table('push_notification_templates')->insert([
                ...$template,
                'available_variables' => json_encode($template['available_variables']),
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('push_notification_templates')) {
            return;
        }

        DB::table('push_notification_templates')
            ->whereIn('key', array_column(self::TEMPLATES, 'key'))
            ->delete();
    }
};
