<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Expect related ad tables truncated before migrate — no default / backfill.
        Schema::table('ad_campaigns', function (Blueprint $table) {
            $table->string('product_family', 32)->after('objective');
            $table->index('product_family');
        });

        Schema::table('highlights', function (Blueprint $table) {
            $table->boolean('ads_allowed')->default(true)->after('is_active');
        });

        Schema::table('drama_serials', function (Blueprint $table) {
            $table->boolean('ads_allowed')->default(true)->after('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('ad_campaigns', function (Blueprint $table) {
            $table->dropIndex(['product_family']);
            $table->dropColumn('product_family');
        });

        Schema::table('highlights', function (Blueprint $table) {
            $table->dropColumn('ads_allowed');
        });

        Schema::table('drama_serials', function (Blueprint $table) {
            $table->dropColumn('ads_allowed');
        });
    }
};
