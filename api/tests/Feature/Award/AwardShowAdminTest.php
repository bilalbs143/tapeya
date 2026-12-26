<?php

namespace Tests\Feature\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardSectionTypeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Enums\User\PlayingRoleEnum;
use App\Events\Broadcast\Award\AwardCategoryRevealed;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardVote;
use App\Services\Award\AwardRuleException;
use App\Services\Award\AwardShowStateMachine;
use App\Support\Award\AwardCache;
use App\Support\Media\MediaDisk;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AwardShowAdminTest extends TestCase
{
    use BuildsAwardShows;
    use RefreshDatabase;

    private function transition(AwardShow $show, string $status, array $winners = [])
    {
        return $this->actingAs($this->admin(), 'api')
            ->postJson("/api/v1/admin/award-shows/{$show->id}/transition", array_filter([
                'status' => $status,
                'winners' => $winners,
            ]));
    }

    private function castVotes(AwardShow $show, $category, AwardNominee $nominee, int $count): void
    {
        for ($i = 0; $i < $count; $i++) {
            AwardVote::create([
                'category_id' => $category->id,
                'nominee_id' => $nominee->id,
                'user_id' => $this->fan()->id,
                'device_key' => hash('sha256', uniqid('', true)),
            ]);
        }
    }

    public function test_non_admin_cannot_reach_admin_endpoints(): void
    {
        $this->actingAs($this->fan(), 'api')->getJson('/api/v1/admin/award-shows')->assertForbidden();
    }

    public function test_broadcast_operator_cannot_reach_awards(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $this->actingAs($this->broadcastOperator(), 'api');

        // The account is real backoffice staff…
        $this->getJson('/api/v1/admin/enums')->assertOk();

        // …but awards are for full administrators, artwork uploads included.
        $this->getJson("/api/v1/admin/award-shows/{$show->id}/tallies")->assertForbidden();
        $this->postJson("/api/v1/admin/award-shows/{$show->id}/transition", ['status' => 'voting_closed'])->assertForbidden();
        $this->postJson("/api/v1/admin/award-shows/{$show->id}/reveal-next")->assertForbidden();
        $this->postJson("/api/v1/admin/award-shows/{$show->id}/duplicate")->assertForbidden();
        $this->patchJson("/api/v1/admin/award-nominees/{$a->id}", [])->assertForbidden();
        $this->postJson("/api/v1/admin/media/award-show/{$show->id}/cover")->assertForbidden();
        $this->deleteJson("/api/v1/admin/media/award-category/{$category->id}/stage_artwork")->assertForbidden();
    }

    public function test_voting_cannot_open_in_production_without_a_device_salt(): void
    {
        [$show] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $machine = app(AwardShowStateMachine::class);
        $this->inProduction();

        config(['awards.device_salt' => null]);
        try {
            $machine->transition($show, AwardShowStatusEnum::VOTING_OPEN);
            $this->fail('Voting opened without a salt.');
        } catch (AwardRuleException $e) {
            $this->assertStringContainsString('AWARDS_DEVICE_SALT', $e->getMessage());
        }
        $this->assertSame(AwardShowStatusEnum::PUBLISHED, $show->refresh()->status);
    }

    public function test_reorder_reaches_fans_at_once(): void
    {
        [$show, $first] = $this->votingShow();
        $second = $this->makeCategory($show);
        $url = "/api/v1/awards/{$show->slug}";
        $fan = $this->fan();
        $this->actingAs($fan, 'api')->getJson($url)->assertJsonPath('data.categories.0.id', $first->id);

        $this->actingAs($this->admin(), 'api')->putJson("/api/v1/admin/award-shows/{$show->id}/categories/order", [
            'ids' => [$second->id, $first->id],
        ])->assertOk();

        $this->actingAs($fan, 'api')->getJson($url)->assertJsonPath('data.categories.0.id', $second->id);
    }

    public function test_cached_document_still_reports_voting_open_and_close_on_time(): void
    {
        [$show] = $this->votingShow();
        $show->update(['voting_opens_at' => now()->addSeconds(10), 'voting_closes_at' => now()->addSeconds(20)]);
        $url = "/api/v1/awards/{$show->slug}";
        $this->actingAs($this->fan(), 'api');

        $this->getJson($url)->assertJsonPath('data.show.voting_open', false);
        $this->travel(11)->seconds();
        $this->getJson($url)->assertJsonPath('data.show.voting_open', true);
        $this->travel(10)->seconds();
        $this->getJson($url)->assertJsonPath('data.show.voting_open', false);
    }

    public function test_admin_creates_show_with_default_sections_and_unique_slug(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin, 'api')->postJson('/api/v1/admin/award-shows', ['name' => 'Fan Awards 2026'])
            ->assertCreated()
            ->assertJsonPath('data.slug', 'fan-awards-2026')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.sections.0.type', 'hero')
            ->assertJsonPath('data.available_transitions', ['published']);

        $this->actingAs($admin, 'api')->postJson('/api/v1/admin/award-shows', ['name' => 'Fan Awards 2026'])
            ->assertCreated()->assertJsonPath('data.slug', 'fan-awards-2026-2');
    }

    public function test_sections_are_validated(): void
    {
        $show = $this->makeShow();
        $this->actingAs($this->admin(), 'api')->patchJson("/api/v1/admin/award-shows/{$show->id}", [
            'sections' => [
                ['id' => 'a', 'type' => 'hero', 'props' => []],
                ['id' => 'a', 'type' => 'carousel', 'props' => []],
                ['id' => 'r', 'type' => 'rich_text', 'props' => []],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors(['sections.0.id', 'sections.1.type', 'sections.2.props.body']);
    }

    public function test_full_fan_vote_lifecycle_freezes_roster_and_results(): void
    {
        $admin = $this->admin();
        $show = $this->makeShow();
        $category = $this->makeCategory($show);
        $a = $this->nominate($category, $this->fan(['name' => 'Babar']));
        $b = $this->nominate($category, $this->fan(['name' => 'Rizwan']));

        $this->transition($show, 'published')->assertOk()->assertJsonPath('data.available_transitions', ['voting_open']);
        $this->transition($show, 'voting_open')->assertOk();

        // Roster frozen: rename does not change the ballot.
        $a->user->update(['name' => 'Renamed']);
        $this->assertSame('Babar', $a->fresh()->display_name);

        $this->castVotes($show, $category, $a, 3);
        $this->castVotes($show, $category, $b, 1);

        // Results hidden publicly until announce.
        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertOk()
            ->assertJsonPath('data.categories.0.nominees.0.display_name', 'Babar')
            ->assertJsonPath('data.categories.0.nominees.0.vote_count', null);

        $this->actingAs($admin, 'api')->getJson("/api/v1/admin/award-shows/{$show->id}/tallies")
            ->assertOk()
            ->assertJsonPath('data.categories.0.suggested_winner_ids', [$a->id])
            ->assertJsonPath('data.categories.0.total_votes', 4);

        $this->transition($show, 'voting_closed')->assertOk();
        $this->transition($show, 'announced')->assertOk();

        $this->assertTrue($a->fresh()->is_winner);
        $this->assertSame(3, $a->fresh()->vote_count);
        $this->assertSame(2, $b->fresh()->rank);

        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.nominees.0.is_winner', true)
            ->assertJsonPath('data.categories.0.nominees.0.vote_count', 3);

        $this->transition($show, 'archived')->assertOk();
        $this->transition($show, 'voting_open')->assertUnprocessable();
    }

    public function test_voting_needs_fan_vote_category_with_enough_nominees(): void
    {
        $show = $this->makeShow(['status' => AwardShowStatusEnum::PUBLISHED]);
        $curated = $this->makeCategory($show, AwardDecisionModeEnum::CURATED);
        $this->transition($show, 'voting_open')->assertUnprocessable();

        $fan = $this->makeCategory($show);
        $this->nominate($fan);
        $this->transition($show, 'voting_open')->assertUnprocessable()
            ->assertJsonPath('message', fn ($m) => str_contains($m, 'at least 2 nominees'));
        $this->assertNotNull($curated);
    }

    public function test_curated_only_show_goes_straight_to_announced_with_ops_pick(): void
    {
        $show = $this->makeShow(['status' => AwardShowStatusEnum::PUBLISHED]);
        $category = $this->makeCategory($show, AwardDecisionModeEnum::CURATED);
        $a = $this->nominate($category);
        $this->nominate($category);

        $this->transition($show, 'announced')->assertUnprocessable(); // no pick
        $this->transition($show, 'announced', [$category->id => [$a->id]])->assertOk();

        $this->assertTrue($a->fresh()->is_winner);
        $this->assertSame(1, $a->fresh()->rank);
        $this->assertNull($a->fresh()->vote_count);
        $this->assertNotNull($a->fresh()->display_name);
    }

    public function test_ties_become_joint_winners_unless_ops_picks(): void
    {
        [$show, $category, $a, $b] = $this->votingShow(AwardShowStatusEnum::VOTING_CLOSED);
        $this->castVotes($show, $category, $a, 2);
        $this->castVotes($show, $category, $b, 2);

        $this->transition($show, 'announced')->assertOk();
        $this->assertTrue($a->fresh()->is_winner);
        $this->assertTrue($b->fresh()->is_winner);
        $this->assertSame(1, $b->fresh()->rank);
    }

    public function test_opted_out_nominee_keeps_votes_but_cannot_win(): void
    {
        [$show, $category, $a, $b] = $this->votingShow(AwardShowStatusEnum::VOTING_CLOSED);
        $this->castVotes($show, $category, $a, 5);
        $this->castVotes($show, $category, $b, 1);
        $a->update(['opted_out_at' => now()]);

        $this->actingAs($this->admin(), 'api')->getJson("/api/v1/admin/award-shows/{$show->id}/tallies")
            ->assertJsonCount(1, 'data.categories.0.warnings');

        $this->transition($show, 'announced', [$category->id => [$a->id]])->assertUnprocessable();
        $this->transition($show, 'announced')->assertOk();

        $this->assertFalse($a->fresh()->is_winner);
        $this->assertSame(5, $a->fresh()->vote_count);
        $this->assertNull($a->fresh()->rank);
        $this->assertTrue($b->fresh()->is_winner);
    }

    public function test_zero_vote_category_requires_an_explicit_pick(): void
    {
        [$show, $category, $a] = $this->votingShow(AwardShowStatusEnum::VOTING_CLOSED);
        $this->transition($show, 'announced')->assertUnprocessable();
        $this->transition($show, 'announced', [$category->id => [$a->id]])->assertOk();
    }

    public function test_edit_rules_while_voting_is_open(): void
    {
        $admin = $this->admin();
        [$show, $category, $a] = $this->votingShow();

        // Fan vote categories and their nominees are locked.
        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-shows/{$show->id}/categories", [
            'title' => 'New', 'decision_mode' => 'fan_vote',
        ])->assertUnprocessable();
        $this->actingAs($admin, 'api')->deleteJson("/api/v1/admin/award-nominees/{$a->id}")->assertUnprocessable();
        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-categories/{$category->id}/nominees", [
            'user_id' => $this->fan()->id,
        ])->assertUnprocessable();
        $this->actingAs($admin, 'api')->patchJson("/api/v1/admin/award-categories/{$category->id}", [
            'decision_mode' => 'curated',
        ])->assertUnprocessable();

        // Curated may still change, and new curated nominees get a snapshot.
        $res = $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-shows/{$show->id}/categories", [
            'title' => 'Jury Pick', 'decision_mode' => 'curated',
        ])->assertCreated();
        $curatedId = $res->json('data.categories.1.id');
        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-categories/{$curatedId}/nominees", [
            'user_id' => $this->fan(['name' => 'Shaheen'])->id,
        ])->assertCreated();
        $this->assertDatabaseHas('award_nominees', ['category_id' => $curatedId, 'display_name' => 'Shaheen']);

        // Copy, reorder and opt-out are always fine.
        $this->actingAs($admin, 'api')->patchJson("/api/v1/admin/award-categories/{$category->id}", ['title' => 'Batter of the Year'])->assertOk();
        $this->actingAs($admin, 'api')->putJson("/api/v1/admin/award-shows/{$show->id}/categories/order", [
            'ids' => [$curatedId, $category->id],
        ])->assertOk()->assertJsonPath('data.categories.0.id', $curatedId);
        $this->actingAs($admin, 'api')->patchJson("/api/v1/admin/award-nominees/{$a->id}", ['opted_out' => true])
            ->assertOk();
        $this->assertNotNull($a->fresh()->opted_out_at);

        // Deleting a show with votes is refused.
        $this->actingAs($admin, 'api')->deleteJson("/api/v1/admin/award-shows/{$show->id}")->assertUnprocessable();
    }

    public function test_reorder_must_list_every_item(): void
    {
        $show = $this->makeShow();
        $c1 = $this->makeCategory($show);
        $this->makeCategory($show);

        $this->actingAs($this->admin(), 'api')->putJson("/api/v1/admin/award-shows/{$show->id}/categories/order", [
            'ids' => [$c1->id],
        ])->assertUnprocessable();
    }

    public function test_nominees_must_be_unique_tapeya_users(): void
    {
        $admin = $this->admin();
        $show = $this->makeShow();
        $category = $this->makeCategory($show);
        $fan = $this->fan();

        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-categories/{$category->id}/nominees", ['user_id' => $fan->id])->assertCreated();
        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-categories/{$category->id}/nominees", ['user_id' => $fan->id])->assertUnprocessable();
        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-categories/{$category->id}/nominees", ['user_id' => 999999])
            ->assertUnprocessable()->assertJsonValidationErrors(['user_id']);
    }

    /** The request body the duplicate page sends for an unedited copy. */
    private function copyOf(AwardShow $show, array $overrides = []): array
    {
        $show->load(['categories.nominees', 'sponsors']);
        $categoryIds = $show->categories->pluck('id')->all();

        return [
            'name' => 'Fan Awards 2027',
            'description' => $show->description,
            'ceremony_enabled' => (bool) $show->ceremony_enabled,
            'hub_priority' => $show->hub_priority ?? 0,
            'copy_theme' => true,
            'copy_sections' => true,
            'copy_cover' => true,
            'copy_stage_artwork' => true,
            'categories' => $show->categories->map(fn (AwardCategory $c) => [
                'source_id' => $c->id,
                'title' => $c->title,
                'description' => $c->description,
                'decision_mode' => $c->decision_mode->value,
                'icon' => $c->icon?->value,
                'icon_svg' => $c->icon_svg,
                'color' => $c->color,
                'copy_stage_artwork' => true,
                'user_ids' => $c->nominees->pluck('user_id')->all(),
            ])->all(),
            'sponsors' => $show->sponsors->map(fn ($s) => [
                'source_id' => $s->id,
                'name' => $s->name,
                'url' => $s->url,
                'category_index' => $s->category_id ? array_search($s->category_id, $categoryIds, true) : null,
                'copy_logo' => true,
            ])->all(),
            ...$overrides,
        ];
    }

    private function duplicate(AwardShow $show, array $overrides = [])
    {
        return $this->actingAs($this->admin(), 'api')
            ->postJson("/api/v1/admin/award-shows/{$show->id}/duplicate", $this->copyOf($show, $overrides));
    }

    public function test_duplicate_copies_the_show_but_not_votes_or_results(): void
    {
        [$source, $category, $a, $b] = $this->votingShow(AwardShowStatusEnum::ANNOUNCED);
        $source->update(['voting_opens_at' => now(), 'theme' => ['primary' => '#112233'], 'hub_priority' => 4, 'ceremony_enabled' => true]);
        $source->sponsors()->create(['name' => 'Show sponsor', 'sort_order' => 1]);
        $source->sponsors()->create(['name' => 'Cat sponsor', 'category_id' => $category->id, 'sort_order' => 2]);
        $this->castVotes($source, $category, $a, 2);

        $res = $this->duplicate($source)
            ->assertCreated()
            ->assertJsonPath('data.name', 'Fan Awards 2027')
            ->assertJsonPath('data.slug', 'fan-awards-2027')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.voting_opens_at', null)
            ->assertJsonPath('data.theme.primary', '#112233')
            ->assertJsonPath('data.hub_priority', 4)
            ->assertJsonPath('data.ceremony_enabled', true)
            ->assertJsonPath('data.categories.0.nominees.0.user_id', $a->user_id)
            ->assertJsonPath('data.categories.0.nominees.1.user_id', $b->user_id)
            ->assertJsonPath('data.categories.0.nominees.0.vote_count', null)
            ->assertJsonPath('data.categories.0.nominees.0.is_winner', false)
            ->assertJsonPath('data.failed_images', []);

        $sponsors = collect($res->json('data.sponsors'))->pluck('category_id', 'name');
        $this->assertNull($sponsors['Show sponsor']);
        $this->assertSame($res->json('data.categories.0.id'), $sponsors['Cat sponsor']);
        $this->assertSame(2, $source->categories()->first()->nominees()->count(), 'the source is untouched');
    }

    public function test_duplicate_saves_the_edited_line_up(): void
    {
        $source = $this->makeShow([
            'theme' => ['primary' => '#112233'],
            'sections' => [['id' => 's1', 'type' => 'rich_text', 'props' => ['title' => 'Custom']]],
        ]);
        $first = $this->makeCategory($source);
        $second = $this->makeCategory($source);
        $player = $this->fan();

        $res = $this->duplicate($source, [
            'description' => 'New season',
            'voting_opens_at' => '2027-01-01T05:00:00.000Z',
            'voting_closes_at' => '2027-01-08T05:00:00.000Z',
            'copy_theme' => false,
            'copy_sections' => false,
            // The first category is left out, the second renamed and moved behind a brand-new one.
            'categories' => [
                ['title' => 'Best Catch', 'decision_mode' => 'curated', 'copy_stage_artwork' => false, 'user_ids' => [$player->id]],
                ['source_id' => $second->id, 'title' => 'Bowler 2027', 'decision_mode' => 'fan_vote', 'copy_stage_artwork' => true, 'user_ids' => []],
            ],
            'sponsors' => [
                ['name' => 'New sponsor', 'url' => 'https://example.com', 'category_index' => 1, 'copy_logo' => false],
            ],
        ])->assertCreated()
            ->assertJsonPath('data.description', 'New season')
            ->assertJsonPath('data.theme', [])
            ->assertJsonPath('data.sections', AwardSectionTypeEnum::defaultSections())
            ->assertJsonCount(2, 'data.categories')
            ->assertJsonPath('data.categories.0.title', 'Best Catch')
            ->assertJsonPath('data.categories.0.decision_mode', 'curated')
            ->assertJsonPath('data.categories.0.nominees.0.user_id', $player->id)
            ->assertJsonPath('data.categories.1.title', 'Bowler 2027')
            ->assertJsonCount(0, 'data.categories.1.nominees');

        $this->assertSame($res->json('data.categories.1.id'), $res->json('data.sponsors.0.category_id'));
        $this->assertTrue(AwardShow::findOrFail($res->json('data.id'))->voting_opens_at->eq('2027-01-01T05:00:00Z'));
        $this->assertSame([$first->id, $second->id], $source->categories()->pluck('id')->all());

        // An empty line-up is fine too.
        $this->duplicate($source, ['categories' => [], 'sponsors' => []])->assertCreated()->assertJsonCount(0, 'data.categories');
    }

    public function test_adding_a_category_or_sponsor_returns_its_id(): void
    {
        $show = $this->makeShow();
        $url = "/api/v1/admin/award-shows/{$show->id}";
        $this->actingAs($this->admin(), 'api');

        $category = $this->postJson("$url/categories", ['title' => 'Batter', 'decision_mode' => 'fan_vote'])
            ->assertCreated()->assertJsonPath('data.id', $show->id)->json('data.created_id');
        $this->assertSame('Batter', $show->categories()->findOrFail($category)->title);

        $sponsor = $this->postJson("$url/sponsors", ['name' => 'Acme'])
            ->assertCreated()->assertJsonPath('data.id', $show->id)->json('data.created_id');
        $this->assertSame('Acme', $show->sponsors()->findOrFail($sponsor)->name);
    }

    public function test_voting_dates_with_an_offset_keep_their_moment(): void
    {
        $this->actingAs($this->admin(), 'api');
        $dates = ['voting_opens_at' => '2027-01-01T10:00:00+05:00', 'voting_closes_at' => '2027-01-08T02:00:00+05:00'];
        $assertUtc = fn ($res) => $res->assertSuccessful()
            ->assertJsonPath('data.voting_opens_at', '2027-01-01T05:00:00+00:00')
            ->assertJsonPath('data.voting_closes_at', '2027-01-07T21:00:00+00:00');

        $id = $assertUtc($this->postJson('/api/v1/admin/award-shows', ['name' => 'Offsets', ...$dates]))->json('data.id');
        $assertUtc($this->duplicate(AwardShow::findOrFail($id), $dates));

        $url = "/api/v1/admin/award-shows/{$id}";
        $this->patchJson($url, ['voting_opens_at' => null, 'voting_closes_at' => null])
            ->assertOk()->assertJsonPath('data.voting_opens_at', null)->assertJsonPath('data.voting_closes_at', null);
        $assertUtc($this->patchJson($url, $dates));
        // UTC, which the backoffice sends, is stored as is.
        $this->patchJson($url, ['voting_opens_at' => '2027-01-01T05:00:00.000Z'])
            ->assertOk()->assertJsonPath('data.voting_opens_at', '2027-01-01T05:00:00+00:00');
    }

    public function test_duplicate_rejects_bad_rows_and_creates_nothing(): void
    {
        $source = $this->makeShow();
        $foreign = $this->makeCategory($this->makeShow());
        $gone = $this->fan(['name' => 'Gone Player']);
        $gone->delete();
        $player = $this->fan();
        $row = fn (array $attrs) => ['title' => 'Batter', 'decision_mode' => 'fan_vote', 'copy_stage_artwork' => false, 'user_ids' => [], ...$attrs];
        $shows = AwardShow::count();

        $res = $this->duplicate($source, [
            'voting_opens_at' => '2027-01-08T10:00:00Z',
            'voting_closes_at' => '2027-01-01T10:00:00Z',
            'categories' => [
                $row(['source_id' => $foreign->id]),
                $row(['user_ids' => [$player->id, $player->id]]),
                $row(['user_ids' => [$gone->id, $this->admin()->id]]),
                $row(['copy_stage_artwork' => true]),
            ],
            'sponsors' => [
                ['name' => 'Lost', 'category_index' => 9, 'copy_logo' => false],
                ['name' => 'New', 'copy_logo' => true],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors([
            'voting_closes_at', 'categories.0.source_id', 'categories.1.user_ids',
            'categories.2.user_ids.0', 'categories.2.user_ids.1', 'categories.3.copy_stage_artwork',
            'sponsors.0.category_index', 'sponsors.1.copy_logo',
        ]);
        $this->assertStringContainsString('Batter: Gone Player', $res->json('errors')['categories.2.user_ids.0'][0]);

        $this->duplicate($source, ['name' => '', 'categories' => [$row(['title' => ''])]])
            ->assertUnprocessable()->assertJsonValidationErrors(['name', 'categories.0.title' => 'The category title field is required.']);
        $this->assertSame($shows, AwardShow::count());
    }

    public function test_duplicate_reports_images_it_could_not_copy(): void
    {
        Storage::fake(MediaDisk::name());
        Storage::disk(MediaDisk::name())->put('awards/covers/here.jpg', 'x');
        $source = $this->makeShow(['cover_path' => 'awards/covers/here.jpg', 'stage_artwork_path' => 'awards/stage/missing.jpg']);
        $source->sponsors()->create(['name' => 'Acme', 'logo_path' => 'awards/sponsors/missing.png', 'sort_order' => 1]);

        $res = $this->duplicate($source)->assertCreated()
            ->assertJsonPath('data.failed_images', ['Stage artwork', 'Acme logo'])
            ->assertJsonPath('data.stage_artwork_url', null);
        $cover = AwardShow::findOrFail($res->json('data.id'))->cover_path;
        $this->assertNotSame('awards/covers/here.jpg', $cover);
        Storage::disk(MediaDisk::name())->assertExists($cover);

        $this->duplicate($source, ['copy_cover' => false, 'copy_stage_artwork' => false, 'sponsors' => []])
            ->assertCreated()->assertJsonPath('data.cover_url', null)->assertJsonPath('data.failed_images', []);
    }

    public function test_hub_lists_current_and_past_shows(): void
    {
        $this->makeShow(['status' => AwardShowStatusEnum::DRAFT, 'name' => 'Hidden']);
        $low = $this->makeShow(['status' => AwardShowStatusEnum::VOTING_OPEN, 'hub_priority' => 1]);
        $high = $this->makeShow(['status' => AwardShowStatusEnum::PUBLISHED, 'hub_priority' => 5]);
        $past = $this->makeShow(['status' => AwardShowStatusEnum::ARCHIVED, 'announced_at' => now()]);

        $this->actingAs($this->fan(), 'api')->getJson('/api/v1/awards')
            ->assertOk()
            ->assertJsonCount(2, 'data.current')
            ->assertJsonPath('data.current.0.slug', $high->slug)
            ->assertJsonPath('data.current.1.slug', $low->slug)
            ->assertJsonPath('data.past.0.slug', $past->slug);
    }

    public function test_hub_cards_count_categories_and_nominees_on_the_ballot(): void
    {
        [$show, $category] = $this->votingShow();
        $this->nominate($category)->update(['opted_out_at' => now()]);
        $this->nominate($this->makeCategory($show));

        $this->actingAs($this->fan(), 'api')->getJson('/api/v1/awards')
            ->assertOk()
            ->assertJsonPath('data.current.0.categories_count', 2)
            ->assertJsonPath('data.current.0.nominees_count', 3);
    }

    public function test_hub_ballot_progress_belongs_to_the_viewer(): void
    {
        [$show, $category, $a] = $this->votingShow();
        $this->makeCategory($show);
        $this->makeCategory($show, AwardDecisionModeEnum::CURATED);
        $published = $this->makeShow(['status' => AwardShowStatusEnum::PUBLISHED, 'hub_priority' => -1]);
        $fan = $this->fan();
        $this->actingAs($fan, 'api')->withHeaders($this->appHeaders())
            ->postJson("/api/v1/awards/{$show->slug}/categories/{$category->id}/vote", ['nominee_id' => $a->id])
            ->assertCreated();

        $this->getJson('/api/v1/awards')
            ->assertJsonPath('data.current.0.ballot', ['voted' => 1, 'total' => 2])
            ->assertJsonPath('data.current.1.slug', $published->slug)
            ->assertJsonPath('data.current.1.ballot', null);
        // Same cached hub, another viewer.
        $this->actingAs($this->fan(), 'api')->getJson('/api/v1/awards')
            ->assertJsonPath('data.current.0.ballot', ['voted' => 0, 'total' => 2]);
    }

    public function test_ceremony_reveals_one_category_at_a_time(): void
    {
        Event::fake([AwardCategoryRevealed::class]);
        $admin = $this->admin();
        [$show, $first, $a] = $this->votingShow(AwardShowStatusEnum::VOTING_CLOSED);
        $show->update(['ceremony_enabled' => true]);
        $second = $this->makeCategory($show);
        $c = $this->nominate($second);
        $this->nominate($second);
        $this->castVotes($show, $first, $a, 1);
        $this->castVotes($show, $second, $c, 1);

        $this->transition($show, 'announced')->assertOk();

        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.revealed', false)
            ->assertJsonPath('data.categories.0.nominees.0.is_winner', null)
            ->assertJsonPath('data.show.results_visible', false)
            ->assertJsonPath('data.show.realtime_channel', "awards.show.{$show->id}");

        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-shows/{$show->id}/reveal-next")->assertOk();
        Event::assertDispatched(AwardCategoryRevealed::class, fn ($e) => $e->category->id === $first->id);

        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.show.results_visible', true)
            ->assertJsonPath('data.categories.0.revealed', true)
            ->assertJsonPath('data.categories.1.revealed', false);
        $this->getJson('/api/v1/awards')
            ->assertJsonPath('data.current.0.results_visible', true);

        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-shows/{$show->id}/reveal-next")->assertOk();
        $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-shows/{$show->id}/reveal-next")->assertUnprocessable();

        // Ceremony cannot be switched off after announce.
        $this->actingAs($admin, 'api')->patchJson("/api/v1/admin/award-shows/{$show->id}", ['ceremony_enabled' => false])
            ->assertUnprocessable();
    }

    public function test_archiving_a_ceremony_show_reveals_the_rest(): void
    {
        [$show, $category, $a] = $this->votingShow(AwardShowStatusEnum::VOTING_CLOSED);
        $show->update(['ceremony_enabled' => true]);
        $this->castVotes($show, $category, $a, 1);
        $this->transition($show, 'announced')->assertOk();
        $this->transition($show, 'archived')->assertOk();

        $this->assertNotNull($category->fresh()->revealed_at);
    }

    public function test_close_expired_command_closes_voting(): void
    {
        [$show] = $this->votingShow();
        $show->update(['voting_closes_at' => now()->subMinute()]);
        [$stillOpen] = $this->votingShow();
        $stillOpen->update(['voting_closes_at' => now()->addHour()]);

        $this->artisan('awards:close-expired')->assertSuccessful();

        $this->assertSame(AwardShowStatusEnum::VOTING_CLOSED, $show->fresh()->status);
        $this->assertSame(AwardShowStatusEnum::VOTING_OPEN, $stillOpen->fresh()->status);
    }

    public function test_public_document_shape_and_unknown_free_sections(): void
    {
        [$show] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);

        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertOk()
            ->assertJsonStructure(['data' => [
                'show' => ['slug', 'name', 'status', 'theme', 'timeline' => ['voting_opens_at', 'voting_closes_at'], 'voting_open'],
                'sections' => [['id', 'type', 'props']],
                'categories' => [['id', 'title', 'decision_mode', 'revealed', 'nominees' => [['id', 'display_name', 'avatar_url', 'playing_role', 'city', 'vote_count', 'rank', 'is_winner']], 'sponsors']],
                'sponsors',
            ]]);

        $this->actingAs($this->fan(), 'api')->getJson('/api/v1/awards/does-not-exist')->assertNotFound();
    }

    public function test_public_document_shares_only_public_profile_details_of_active_players(): void
    {
        [$show, $category] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $player = $this->fan(['playing_role' => PlayingRoleEnum::ALL_ROUNDER, 'city' => 'Lahore']);
        $nominee = $this->nominate($category, $player);
        $find = fn () => collect($this->actingAs($this->fan(), 'api')
            ->getJson("/api/v1/awards/{$show->slug}")->assertOk()->json('data.categories.0.nominees'))
            ->firstWhere('id', $nominee->id);

        $this->assertSame(['All Rounder', 'Lahore'], [$find()['playing_role'], $find()['city']]);
        $this->assertArrayNotHasKey('phone', $find());

        $player->delete();
        AwardCache::invalidate($show->id);
        $this->assertSame([null, null], [$find()['playing_role'], $find()['city']]);
    }

    public function test_stage_artwork_per_show_with_category_override(): void
    {
        Storage::fake(MediaDisk::name());
        [$show, $category] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $admin = $this->admin();
        $upload = fn (string $type, int $id) => $this->actingAs($admin, 'api')
            ->post("/api/v1/admin/media/{$type}/{$id}/stage_artwork", ['file' => UploadedFile::fake()->image('stage.jpg', 1200, 800)])
            ->assertOk();

        $upload('award-show', $show->id);
        $doc = $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")->assertOk();
        $this->assertNotNull($doc->json('data.show.stage_artwork_url'));
        $this->assertNull($doc->json('data.categories.0.stage_artwork_url'), 'no override: the app falls back to the show');

        $upload('award-category', $category->id);
        $category->refresh();
        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.stage_artwork_url', MediaDisk::url($category->stage_artwork_path));
        $this->actingAs($admin, 'api')->getJson("/api/v1/admin/award-shows/{$show->id}")
            ->assertJsonPath('data.stage_artwork_url', MediaDisk::url($show->refresh()->stage_artwork_path))
            ->assertJsonPath('data.categories.0.stage_artwork_url', MediaDisk::url($category->stage_artwork_path));

        // Duplicates get their own copies, so deleting one never breaks the other.
        $copyId = $this->duplicate($show)->assertCreated()->json('data.id');
        $copy = AwardShow::with('categories')->findOrFail($copyId);
        $this->assertNotSame($show->stage_artwork_path, $copy->stage_artwork_path);
        Storage::disk(MediaDisk::name())->assertExists($copy->categories->first()->stage_artwork_path);

        // Removing the override deletes the file and the (cached) document falls back to the show's.
        $this->actingAs($admin, 'api')->deleteJson("/api/v1/admin/media/award-category/{$category->id}/stage_artwork")->assertNoContent();
        Storage::disk(MediaDisk::name())->assertMissing($category->stage_artwork_path);
        $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.stage_artwork_url', null);
    }

    public function test_category_icon_is_picked_uploaded_or_left_to_the_app(): void
    {
        [$show, $category] = $this->votingShow(AwardShowStatusEnum::VOTING_OPEN);
        $admin = $this->admin();
        $patch = fn (array $body) => $this->actingAs($admin, 'api')->patchJson("/api/v1/admin/award-categories/{$category->id}", $body);
        $public = fn () => $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")->assertOk();
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h9" onclick="x()"/></svg>';
        $clean = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h9"/></svg>';

        $public()->assertJsonPath('data.categories.0.icon', null)->assertJsonPath('data.categories.0.icon_svg', null);

        $patch(['icon' => 'stumps'])->assertOk()->assertJsonPath('data.categories.0.icon', 'stumps');
        $public()->assertJsonPath('data.categories.0.icon', 'stumps');

        $patch(['icon' => 'custom', 'icon_svg' => $svg])->assertOk()->assertJsonPath('data.categories.0.icon_svg', $clean);
        $public()->assertJsonPath('data.categories.0.icon', 'custom')->assertJsonPath('data.categories.0.icon_svg', $clean);
        $patch(['title' => 'Renamed'])->assertOk()->assertJsonPath('data.categories.0.icon_svg', $clean);

        $this->duplicate($show)->assertCreated()
            ->assertJsonPath('data.categories.0.icon', 'custom')
            ->assertJsonPath('data.categories.0.icon_svg', $clean);

        $patch(['icon' => 'nope'])->assertUnprocessable()->assertJsonValidationErrors('icon');
        $patch(['icon' => 'custom'])->assertUnprocessable()->assertJsonValidationErrors(['icon_svg' => 'Upload an SVG icon']);
        $patch(['icon' => 'custom', 'icon_svg' => str_replace('<path', '<script/><path', $svg)])
            ->assertUnprocessable()->assertJsonValidationErrors(['icon_svg' => '<script>']);

        // Back to automatic: the drawing goes too.
        $patch(['icon' => null, 'icon_svg' => $svg])->assertOk()->assertJsonPath('data.categories.0.icon_svg', null);
    }

    public function test_category_colour_is_picked_or_left_to_the_app(): void
    {
        [$show, $category] = $this->votingShow(AwardShowStatusEnum::VOTING_OPEN);
        $admin = $this->admin();
        $patch = fn (array $body) => $this->actingAs($admin, 'api')->patchJson("/api/v1/admin/award-categories/{$category->id}", $body);
        $public = fn () => $this->actingAs($this->fan(), 'api')->getJson("/api/v1/awards/{$show->slug}")->assertOk();

        $public()->assertJsonPath('data.categories.0.color', null);
        $patch(['color' => '#a78bfa'])->assertOk()->assertJsonPath('data.categories.0.color', '#a78bfa');
        $patch(['title' => 'Renamed'])->assertOk();
        $public()->assertJsonPath('data.categories.0.color', '#a78bfa');
        $this->duplicate($show)->assertCreated()->assertJsonPath('data.categories.0.color', '#a78bfa');

        foreach (['red', '#fff', '#a78bfa;x'] as $bad) {
            $patch(['color' => $bad])->assertUnprocessable()->assertJsonValidationErrors('color');
        }

        $patch(['color' => null])->assertOk()->assertJsonPath('data.categories.0.color', null);
    }

    public function test_removing_a_category_deletes_its_stage_artwork(): void
    {
        Storage::fake(MediaDisk::name());
        $admin = $this->admin();
        $show = AwardShow::create(['name' => 'Draft Awards', 'slug' => 'draft-awards']);
        $categoryId = $this->actingAs($admin, 'api')->postJson("/api/v1/admin/award-shows/{$show->id}/categories", [
            'title' => 'Batter of the Year', 'decision_mode' => AwardDecisionModeEnum::FAN_VOTE->value,
        ])->assertSuccessful()->json('data.categories.0.id');
        $this->actingAs($admin, 'api')
            ->post("/api/v1/admin/media/award-category/{$categoryId}/stage_artwork", ['file' => UploadedFile::fake()->image('stage.jpg')])
            ->assertOk();
        $path = AwardCategory::findOrFail($categoryId)->stage_artwork_path;
        Storage::disk(MediaDisk::name())->assertExists($path);

        $this->actingAs($admin, 'api')->deleteJson("/api/v1/admin/award-categories/{$categoryId}")->assertOk();
        Storage::disk(MediaDisk::name())->assertMissing($path);
    }

    public function test_public_document_is_cached_until_the_show_changes(): void
    {
        [$show, $category] = $this->votingShow(AwardShowStatusEnum::PUBLISHED);
        $fan = $this->fan();

        $this->actingAs($fan, 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.title', $category->title);

        // Bypass model events: a raw write must not show up while cached…
        \DB::table('award_categories')->where('id', $category->id)->update(['title' => 'Raw Edit']);
        $this->actingAs($fan, 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.title', $category->title);

        // …but any model write invalidates it.
        $category->refresh()->update(['title' => 'Batter of the Year']);
        $this->actingAs($fan, 'api')->getJson("/api/v1/awards/{$show->slug}")
            ->assertJsonPath('data.categories.0.title', 'Batter of the Year');
    }

    public function test_partial_timeline_update_is_checked_against_stored_dates(): void
    {
        $show = $this->makeShow(['voting_opens_at' => now()->addDays(2)]);

        $this->actingAs($this->admin(), 'api')->patchJson("/api/v1/admin/award-shows/{$show->id}", [
            'voting_closes_at' => now()->addDay()->toIso8601String(),
        ])->assertUnprocessable()->assertJsonValidationErrors(['voting_closes_at']);
    }
}
