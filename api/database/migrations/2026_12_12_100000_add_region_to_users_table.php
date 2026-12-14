<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Silent, server-detected region ("City, Country" or "Country") from the request IP.
 * Separate from the user-entered profile country/city.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('region', 150)->nullable()->after('city');
            $table->timestamp('region_updated_at')->nullable()->after('region');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['region', 'region_updated_at']);
        });
    }
};
