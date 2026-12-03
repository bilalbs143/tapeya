<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Quick Match used to mint a throwaway team for every typed side name. Flag those
 * as ad-hoc so club search hides them, while "my teams" can still offer a rematch.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('teams', function (Blueprint $table) {
            $table->boolean('is_ad_hoc')->default(false)->after('icon_players')->index();
        });

        // Backfill: teams that only ever played quick matches and never joined a tournament.
        DB::statement(<<<'SQL'
            UPDATE teams SET is_ad_hoc = TRUE
            WHERE NOT EXISTS (SELECT 1 FROM tournament_team tt WHERE tt.team_id = teams.id)
              AND EXISTS (
                SELECT 1 FROM matches m
                WHERE m.kind = 'quick' AND (m.home_team_id = teams.id OR m.away_team_id = teams.id)
              )
              AND NOT EXISTS (
                SELECT 1 FROM matches m
                WHERE m.kind <> 'quick' AND (m.home_team_id = teams.id OR m.away_team_id = teams.id)
              )
        SQL);
    }

    public function down(): void
    {
        Schema::table('teams', function (Blueprint $table) {
            $table->dropIndex(['is_ad_hoc']);
            $table->dropColumn('is_ad_hoc');
        });
    }
};
