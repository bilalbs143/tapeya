<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tournament-scoped squads. A team in a tournament uses its own squad once one is saved
 * (`tournament_team.has_own_squad`); until then it uses the club roster (`team_user`).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tournament_team_players', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id')->constrained('tournaments')->cascadeOnDelete();
            $table->foreignId('team_id')->constrained('teams')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['tournament_id', 'team_id', 'user_id']);
            $table->index(['tournament_id', 'user_id']);
        });

        Schema::table('tournament_team', function (Blueprint $table) {
            $table->boolean('has_own_squad')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('tournament_team', function (Blueprint $table) {
            $table->dropColumn('has_own_squad');
        });
        Schema::dropIfExists('tournament_team_players');
    }
};
