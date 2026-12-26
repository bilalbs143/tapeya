<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Fan Awards (docs/FAN_AWARDS_DESIGN.md §3).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('award_shows', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('slug', 191)->unique();
            $table->text('description')->nullable();
            $table->string('cover_path')->nullable();
            // Background art tinted into the app's award stage; a category may set its own.
            $table->string('stage_artwork_path')->nullable();
            $table->json('theme')->nullable();
            $table->string('status', 20)->default('draft');
            $table->timestamp('voting_opens_at')->nullable();
            $table->timestamp('voting_closes_at')->nullable();
            $table->timestamp('announced_at')->nullable();
            // When the "voting is open" push went out, so it is sent once even if ops open voting early.
            $table->timestamp('voting_notified_at')->nullable();
            $table->json('sections')->nullable();
            $table->boolean('ceremony_enabled')->default(false);
            $table->integer('hub_priority')->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['status', 'voting_closes_at']);
        });

        Schema::create('award_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('show_id')->constrained('award_shows')->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->string('stage_artwork_path')->nullable();
            // Null: the app picks one from the title. `icon_svg` only for icon = custom.
            $table->string('icon', 20)->nullable();
            $table->text('icon_svg')->nullable();
            // #RRGGBB. Null: the app gives one by position in the show.
            $table->string('color', 7)->nullable();
            $table->string('decision_mode', 20);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamp('revealed_at')->nullable();
            $table->timestamps();

            $table->index(['show_id', 'sort_order']);
        });

        Schema::create('award_nominees', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained('award_categories')->cascadeOnDelete();
            // Required on create; nullable only so a hard-deleted user keeps the snapshot row.
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('display_name')->nullable();
            $table->string('avatar_path')->nullable();
            $table->timestamp('opted_out_at')->nullable();
            $table->unsignedInteger('vote_count')->nullable();
            $table->unsignedInteger('rank')->nullable();
            $table->boolean('is_winner')->default(false);
            $table->timestamps();

            $table->unique(['category_id', 'user_id']);
            $table->index(['category_id', 'sort_order']);
        });

        Schema::create('award_votes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained('award_categories')->cascadeOnDelete();
            $table->foreignId('nominee_id')->constrained('award_nominees')->cascadeOnDelete();
            // Never delete votes when an account goes away.
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('device_key', 64);
            $table->unsignedSmallInteger('weight')->default(1);
            $table->string('platform', 10)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->unique(['user_id', 'category_id']);
            $table->unique(['device_key', 'category_id']);
            $table->index(['category_id', 'nominee_id']);
        });

        Schema::create('award_sponsors', function (Blueprint $table) {
            $table->id();
            $table->foreignId('show_id')->constrained('award_shows')->cascadeOnDelete();
            $table->foreignId('category_id')->nullable()->constrained('award_categories')->cascadeOnDelete();
            $table->string('name');
            $table->string('logo_path')->nullable();
            $table->string('url', 2048)->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();

            $table->index(['show_id', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('award_sponsors');
        Schema::dropIfExists('award_votes');
        Schema::dropIfExists('award_nominees');
        Schema::dropIfExists('award_categories');
        Schema::dropIfExists('award_shows');
    }
};
