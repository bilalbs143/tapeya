<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One key per ball from the scoring app, so a ball resent after a lost reply is saved once.
 * Null for older apps; Postgres allows many nulls in a unique index.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('balls', function (Blueprint $table) {
            $table->string('client_key', 64)->nullable();
            $table->unique(['innings_id', 'client_key'], 'balls_innings_client_key_unique');
        });
    }

    public function down(): void
    {
        Schema::table('balls', function (Blueprint $table) {
            $table->dropUnique('balls_innings_client_key_unique');
            $table->dropColumn('client_key');
        });
    }
};
