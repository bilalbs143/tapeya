<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tournament-level match format. New fixtures inherit these so organizers
 * don't re-enter overs / players for every match.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->unsignedSmallInteger('default_overs')->nullable()->after('number_of_groups');
            $table->unsignedTinyInteger('default_players_per_side')->nullable()->after('default_overs');
        });
    }

    public function down(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn(['default_overs', 'default_players_per_side']);
        });
    }
};
