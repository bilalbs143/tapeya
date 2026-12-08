<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('highlights', function (Blueprint $table) {
            $table->unsignedInteger('duration_seconds')->nullable()->after('duration');
            $table->json('ad_midroll_cues_sec')->nullable()->after('ads_allowed');
        });

        Schema::table('drama_episodes', function (Blueprint $table) {
            $table->unsignedInteger('duration_seconds')->nullable()->after('duration');
            $table->json('ad_midroll_cues_sec')->nullable()->after('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('highlights', function (Blueprint $table) {
            $table->dropColumn(['duration_seconds', 'ad_midroll_cues_sec']);
        });

        Schema::table('drama_episodes', function (Blueprint $table) {
            $table->dropColumn(['duration_seconds', 'ad_midroll_cues_sec']);
        });
    }
};
