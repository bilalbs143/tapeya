<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Super Over (docs/SUPER_OVER.md §6).
 *
 * innings — per-innings limits and target, so a Super Over reuses the normal scoring engine.
 * matches — tie decision state, result type, the knockout flag and the last round's length.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('innings', function (Blueprint $table) {
            $table->boolean('is_super_over')->default(false)->after('innings_number');
            $table->unsignedTinyInteger('super_over_round')->nullable()->after('is_super_over');
            $table->unsignedSmallInteger('max_balls')->nullable()->after('super_over_round');
            $table->unsignedTinyInteger('max_wickets')->nullable()->after('max_balls');
            $table->unsignedSmallInteger('target')->nullable()->after('max_wickets');
        });

        Schema::table('matches', function (Blueprint $table) {
            $table->boolean('is_knockout')->default(false)->after('group_index');
            $table->boolean('tie_pending')->default(false)->after('winning_team_id');
            $table->string('result_type', 20)->nullable()->after('tie_pending');
            $table->unsignedSmallInteger('super_over_balls')->nullable()->after('result_type');
        });
    }

    public function down(): void
    {
        Schema::table('matches', function (Blueprint $table) {
            $table->dropColumn(['is_knockout', 'tie_pending', 'result_type', 'super_over_balls']);
        });

        Schema::table('innings', function (Blueprint $table) {
            $table->dropColumn(['is_super_over', 'super_over_round', 'max_balls', 'max_wickets', 'target']);
        });
    }
};
