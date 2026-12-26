<?php

use App\Http\Controllers\Admin\Ad\AdCampaignController;
use App\Http\Controllers\Admin\Ad\AdCreativeController;
use App\Http\Controllers\Admin\Ad\BrandPartnerController;
use App\Http\Controllers\Admin\Ad\LiveAdTakeController;
use App\Http\Controllers\Admin\AnalyticsDashboardController;
use App\Http\Controllers\Admin\Auth\AdminAuthController;
use App\Http\Controllers\Admin\Award\AwardShowContentController;
use App\Http\Controllers\Admin\Award\AwardShowController;
use App\Http\Controllers\Admin\CountryController;
use App\Http\Controllers\Admin\CricketDashboardController;
use App\Http\Controllers\Admin\DramaEpisodeController as AdminDramaEpisodeController;
use App\Http\Controllers\Admin\DramaSerialController as AdminDramaSerialController;
use App\Http\Controllers\Admin\EnumController;
use App\Http\Controllers\Admin\GraphicCommandCatalogController;
use App\Http\Controllers\Admin\GraphicCommandController;
use App\Http\Controllers\Admin\GraphicSessionController;
use App\Http\Controllers\Admin\GraphicSignedUrlController;
use App\Http\Controllers\Admin\GraphicThemeController;
use App\Http\Controllers\Admin\HeroSliderController;
use App\Http\Controllers\Admin\HighlightController as AdminHighlightController;
use App\Http\Controllers\Admin\LiveStreamController;
use App\Http\Controllers\Admin\MainDashboardController;
use App\Http\Controllers\Admin\MatchGraphicCaptionController;
use App\Http\Controllers\Admin\MatchGraphicPlayerListController;
use App\Http\Controllers\Admin\MediaController;
use App\Http\Controllers\Admin\NotificationController;
use App\Http\Controllers\Admin\PlayerController;
use App\Http\Controllers\Admin\PostController as AdminPostController;
use App\Http\Controllers\Admin\PostReportController as AdminPostReportController;
use App\Http\Controllers\Admin\PushNotificationController;
use App\Http\Controllers\Admin\PushNotificationTemplateController;
use App\Http\Controllers\Admin\QuickMatchController;
use App\Http\Controllers\Admin\Shop\BrandController as AdminBrandController;
use App\Http\Controllers\Admin\Shop\CategoryController as AdminCategoryController;
use App\Http\Controllers\Admin\Shop\EcommerceDashboardController;
use App\Http\Controllers\Admin\Shop\OrderController as AdminOrderController;
use App\Http\Controllers\Admin\Shop\ProductController as AdminProductController;
use App\Http\Controllers\Admin\Shop\VendorController as AdminVendorController;
use App\Http\Controllers\Admin\StaticPageController;
use App\Http\Controllers\Admin\StreamController;
use App\Http\Controllers\Admin\SupportMessageController as AdminSupportMessageController;
use App\Http\Controllers\Admin\SystemSettingController;
use App\Http\Controllers\Admin\TeamController;
use App\Http\Controllers\Admin\TournamentBroadcasterController;
use App\Http\Controllers\Admin\TournamentController;
use App\Http\Controllers\Admin\TournamentInterestCampaignController;
use App\Http\Controllers\Admin\TournamentInterestSubmissionController;
use App\Http\Controllers\Admin\TournamentMatchController;
use App\Http\Controllers\Admin\TournamentMatchSquadController;
use App\Http\Controllers\Admin\TournamentTeamsController;
use App\Http\Controllers\Admin\TournamentTeamSquadController;
use App\Http\Controllers\Admin\UserController;
use App\Http\Controllers\Admin\UserReportController as AdminUserReportController;
use App\Http\Controllers\Admin\UserSearchController;
use App\Http\Controllers\Admin\YoutubeStreamKeyController;
use Illuminate\Support\Facades\Route;

Route::prefix('admin')->group(function () {
    Route::post('/login', [AdminAuthController::class, 'login'])->middleware('throttle:5,1');
    Route::post('/logout', [AdminAuthController::class, 'logout'])->middleware('auth:api');

    Route::middleware(['auth:api', 'admin.only'])->group(function () {
        Route::get('enums', [EnumController::class, 'index']);

        Route::apiResource('highlights', AdminHighlightController::class);
        Route::apiResource('drama-serials', AdminDramaSerialController::class);
        Route::apiResource('drama-episodes', AdminDramaEpisodeController::class);
        Route::get('posts', [AdminPostController::class, 'index']);
        Route::get('posts/{post}', [AdminPostController::class, 'show']);
        Route::patch('posts/{post}', [AdminPostController::class, 'update']);
        Route::post('posts/{post}/reprocess', [AdminPostController::class, 'reprocess']);
        Route::delete('posts/{post}', [AdminPostController::class, 'destroy']);
        Route::get('post-reports', [AdminPostReportController::class, 'index']);
        Route::get('post-reports/{postReport}', [AdminPostReportController::class, 'show']);
        Route::patch('post-reports/{postReport}', [AdminPostReportController::class, 'update']);
        Route::get('user-reports', [AdminUserReportController::class, 'index']);
        Route::patch('user-reports/{userReport}', [AdminUserReportController::class, 'update']);

        Route::get('support-messages', [AdminSupportMessageController::class, 'index']);
        Route::get('support-messages/{supportMessage}', [AdminSupportMessageController::class, 'show']);
        Route::patch('support-messages/{supportMessage}', [AdminSupportMessageController::class, 'update']);

        Route::get('push-notifications', [PushNotificationController::class, 'index']);
        Route::post('push-notifications/send', [PushNotificationController::class, 'send']);
        Route::get('push-notifications/{pushNotificationLog}', [PushNotificationController::class, 'show']);
        Route::get('push-notification-templates', [PushNotificationTemplateController::class, 'index']);
        Route::get('push-notification-templates/{pushNotificationTemplate}', [PushNotificationTemplateController::class, 'show']);
        Route::patch('push-notification-templates/{pushNotificationTemplate}', [PushNotificationTemplateController::class, 'update']);
        Route::get('notifications', [NotificationController::class, 'index']);
        Route::patch('notifications/read-all', [NotificationController::class, 'markAllAsRead']);
        Route::delete('notifications', [NotificationController::class, 'flush']);
        Route::patch('notifications/{id}/read', [NotificationController::class, 'markAsRead']);

        Route::get('users/search', [UserSearchController::class, 'index']);
        Route::apiResource('users', UserController::class);
        Route::post('users/{user}/broadcast-ban', [UserController::class, 'broadcastBan']);
        Route::post('players/import-csv', [PlayerController::class, 'importCsv']);
        Route::post('players/{player}/broadcast-ban', [PlayerController::class, 'broadcastBan']);
        Route::apiResource('players', PlayerController::class)->only(['index', 'store', 'show', 'update']);

        Route::apiResource('teams', TeamController::class);

        Route::apiResource('hero-sliders', HeroSliderController::class);
        Route::apiResource('static-pages', StaticPageController::class);

        Route::apiResource('brand-partners', BrandPartnerController::class);
        Route::post('brand-partners/{brand_partner}/compose-post', [BrandPartnerController::class, 'composePost']);
        Route::apiResource('ad-campaigns', AdCampaignController::class);
        Route::get('ad-campaigns/{ad_campaign}/eligibility-preview', [AdCampaignController::class, 'eligibilityPreview']);
        Route::get('ad-campaigns/{ad_campaign}/stats', [AdCampaignController::class, 'stats']);
        Route::apiResource('ad-creatives', AdCreativeController::class);
        Route::post('ad-creatives/{ad_creative}/approve', [AdCreativeController::class, 'approve']);
        Route::post('ad-creatives/{ad_creative}/reject', [AdCreativeController::class, 'reject']);
        Route::post('ad-creatives/{ad_creative}/pause', [AdCreativeController::class, 'pause']);
        Route::get('live-ad-takes', [LiveAdTakeController::class, 'index']);
        Route::post('live-ad-takes', [LiveAdTakeController::class, 'store']);
        Route::post('live-ad-takes/end-all', [LiveAdTakeController::class, 'endAll']);
        Route::post('live-ad-takes/{live_ad_take}/end', [LiveAdTakeController::class, 'end']);
        Route::get('system-settings', [SystemSettingController::class, 'index']);
        Route::get('system-settings/{key}', [SystemSettingController::class, 'show'])->where('key', '[a-z0-9_]+');
        Route::patch('system-settings/{key}', [SystemSettingController::class, 'patch'])->where('key', '[a-z0-9_]+');

        Route::apiResource('tournaments', TournamentController::class);
        Route::get('tournaments/{tournament}/broadcaster', [TournamentBroadcasterController::class, 'index']);
        Route::post('tournaments/{tournament}/broadcaster', [TournamentBroadcasterController::class, 'store']);
        Route::delete('tournaments/{tournament}/broadcaster', [TournamentBroadcasterController::class, 'destroy']);
        Route::get('tournaments/{tournament}/teams', [TournamentTeamsController::class, 'index']);
        Route::post('tournaments/{tournament}/teams', [TournamentTeamsController::class, 'store']);
        Route::patch('tournaments/{tournament}/teams/{team}', [TournamentTeamsController::class, 'update']);
        Route::delete('tournaments/{tournament}/teams/{team}', [TournamentTeamsController::class, 'destroy']);
        Route::get('tournaments/{tournament}/teams/{team}/squad', [TournamentTeamSquadController::class, 'show']);
        Route::post('tournaments/{tournament}/teams/{team}/squad', [TournamentTeamSquadController::class, 'store']);
        Route::get('tournaments/{tournament}/squad-occupancy', [TournamentTeamSquadController::class, 'occupancy']);
        Route::get('tournaments/{tournament}/matches', [TournamentMatchController::class, 'index']);
        Route::post('tournaments/{tournament}/matches', [TournamentMatchController::class, 'store']);

        Route::get('quick-matches', [QuickMatchController::class, 'index']);
        Route::get('quick-matches/{quickMatch}', [QuickMatchController::class, 'show']);
        Route::post('quick-matches/{quickMatch}/cancel', [QuickMatchController::class, 'cancel']);

        Route::get('matches/{match}', [TournamentMatchController::class, 'show']);
        Route::match(['post', 'patch'], 'matches/{match}', [TournamentMatchController::class, 'update']);
        Route::get('matches/{match}/teams/{team}/squad', [TournamentMatchSquadController::class, 'show']);
        Route::post('matches/{match}/teams/{team}/squad', [TournamentMatchSquadController::class, 'store']);
        Route::get('matches/{match}/graphic-player-lists', MatchGraphicPlayerListController::class);

        Route::post('matches/{match}/stream', [StreamController::class, 'create']);
        Route::get('matches/{match}/stream', [StreamController::class, 'show']);
        Route::post('matches/{match}/stream/end', [StreamController::class, 'end']);
        Route::delete('matches/{match}/stream', [StreamController::class, 'destroy']);
        Route::post('matches/{match}/stream/sync', [StreamController::class, 'sync']);
        Route::patch('matches/{match}/stream/provider', [StreamController::class, 'setProvider']);
        Route::apiResource('live-streams', LiveStreamController::class)
            ->parameters(['live-streams' => 'stream'])
            ->only(['index', 'store', 'show', 'update', 'destroy']);
        Route::post('live-streams/{stream}/start', [LiveStreamController::class, 'start']);
        Route::post('live-streams/{stream}/end', [LiveStreamController::class, 'end']);
        Route::post('live-streams/{stream}/sync', [LiveStreamController::class, 'sync']);
        Route::post('live-streams/{stream}/setup', [LiveStreamController::class, 'setup']);
        Route::apiResource('youtube-stream-keys', YoutubeStreamKeyController::class)
            ->only(['index', 'store', 'show', 'update', 'destroy']);

        Route::get('graphic-themes', [GraphicThemeController::class, 'index']);
        Route::get('graphic-command-catalog', [GraphicCommandCatalogController::class, 'index']);
        Route::get('matches/{match}/graphic-session', [GraphicSessionController::class, 'show']);
        Route::post('matches/{match}/graphic-session', [GraphicSessionController::class, 'store']);
        Route::get('matches/{match}/graphic-session/signed-url', [GraphicSignedUrlController::class, 'signedUrl']);
        Route::match(['put', 'patch'], 'matches/{match}/graphic-session', [GraphicSessionController::class, 'update']);
        Route::get('matches/{match}/graphic-session/captions', [MatchGraphicCaptionController::class, 'index']);
        Route::post('matches/{match}/graphic-session/captions', [MatchGraphicCaptionController::class, 'store']);
        Route::match(['put', 'patch'], 'matches/{match}/graphic-session/captions/{caption}', [MatchGraphicCaptionController::class, 'update']);
        Route::delete('matches/{match}/graphic-session/captions/{caption}', [MatchGraphicCaptionController::class, 'destroy']);
        Route::get('matches/{match}/graphic-session/commands', [GraphicCommandController::class, 'index']);
        Route::delete('matches/{match}/graphic-session/commands', [GraphicCommandController::class, 'destroyHistory']);
        Route::post('matches/{match}/graphic-session/commands', [GraphicCommandController::class, 'store']);
        Route::post('matches/{match}/graphic-session/commands/{command}/activate', [GraphicCommandController::class, 'activate']);

        Route::post('media/{type}/{id}/{field}', [MediaController::class, 'upload']);
        Route::delete('media/{type}/{id}/{field}', [MediaController::class, 'delete']);

        Route::middleware(['admin.full'])->group(function () {
            Route::get('dashboard-stats', MainDashboardController::class);
            Route::get('analytics-dashboard-stats', AnalyticsDashboardController::class);
            Route::get('cricket/dashboard-stats', CricketDashboardController::class);
        });

        Route::get('countries', [CountryController::class, 'index']);
        Route::get('countries/cities', [CountryController::class, 'cities']);

        // Fan Awards (docs/FAN_AWARDS_DESIGN.md). To reuse a show, duplicate it. Full administrators only.
        Route::middleware(['admin.full'])->group(function () {
            Route::prefix('award-shows')->group(function () {
                Route::get('/', [AwardShowController::class, 'index']);
                Route::post('/', [AwardShowController::class, 'store']);
                Route::get('{show}', [AwardShowController::class, 'show']);
                Route::patch('{show}', [AwardShowController::class, 'update']);
                Route::delete('{show}', [AwardShowController::class, 'destroy']);
                Route::post('{show}/duplicate', [AwardShowController::class, 'duplicate']);
                Route::post('{show}/transition', [AwardShowController::class, 'transition']);
                Route::get('{show}/tallies', [AwardShowController::class, 'tallies']);
                Route::post('{show}/reveal-next', [AwardShowController::class, 'revealNext']);
                Route::post('{show}/categories', [AwardShowContentController::class, 'storeCategory']);
                Route::put('{show}/categories/order', [AwardShowContentController::class, 'reorderCategories']);
                Route::post('{show}/sponsors', [AwardShowContentController::class, 'storeSponsor']);
                Route::put('{show}/sponsors/order', [AwardShowContentController::class, 'reorderSponsors']);
            });
            Route::patch('award-categories/{category}', [AwardShowContentController::class, 'updateCategory']);
            Route::delete('award-categories/{category}', [AwardShowContentController::class, 'destroyCategory']);
            Route::post('award-categories/{category}/nominees', [AwardShowContentController::class, 'storeNominee']);
            Route::put('award-categories/{category}/nominees/order', [AwardShowContentController::class, 'reorderNominees']);
            Route::patch('award-nominees/{nominee}', [AwardShowContentController::class, 'updateNominee']);
            Route::delete('award-nominees/{nominee}', [AwardShowContentController::class, 'destroyNominee']);
            Route::patch('award-sponsors/{sponsor}', [AwardShowContentController::class, 'updateSponsor']);
            Route::delete('award-sponsors/{sponsor}', [AwardShowContentController::class, 'destroySponsor']);
        });

        Route::get('interest-campaigns', [TournamentInterestCampaignController::class, 'index']);
        Route::post('interest-campaigns', [TournamentInterestCampaignController::class, 'store']);
        Route::get('interest-campaigns/{campaign}', [TournamentInterestCampaignController::class, 'show']);
        Route::match(['put', 'patch'], 'interest-campaigns/{campaign}', [TournamentInterestCampaignController::class, 'update']);
        Route::delete('interest-campaigns/{campaign}', [TournamentInterestCampaignController::class, 'destroy']);
        Route::get('interest-campaigns/{campaign}/submissions/export', [TournamentInterestCampaignController::class, 'exportSubmissions']);
        Route::get('interest-submissions', [TournamentInterestSubmissionController::class, 'index']);
        Route::get('interest-submissions/{submission}', [TournamentInterestSubmissionController::class, 'show']);
        Route::match(['put', 'patch'], 'interest-submissions/{submission}', [TournamentInterestSubmissionController::class, 'update']);

        Route::prefix('shop')->group(function () {
            Route::get('dashboard-stats', EcommerceDashboardController::class)
                ->middleware('admin.permission:shop.orders.oversee');
            Route::apiResource('brands', AdminBrandController::class)
                ->middleware('admin.permission:shop.catalog.manage');
            Route::apiResource('categories', AdminCategoryController::class)
                ->middleware('admin.permission:shop.catalog.manage');
            Route::apiResource('vendors', AdminVendorController::class)
                ->middleware('admin.permission:shop.vendors.manage');
            Route::post('vendors/{vendor}/approve', [AdminVendorController::class, 'approve'])
                ->middleware('admin.permission:shop.vendors.manage');
            Route::post('vendors/{vendor}/suspend', [AdminVendorController::class, 'suspend'])
                ->middleware('admin.permission:shop.vendors.manage');
            Route::post('vendors/{vendor}/reject', [AdminVendorController::class, 'reject'])
                ->middleware('admin.permission:shop.vendors.manage');
            Route::apiResource('products', AdminProductController::class)
                ->middleware('admin.permission:shop.products.oversee');
            Route::get('orders', [AdminOrderController::class, 'index'])
                ->middleware('admin.permission:shop.orders.oversee');
            Route::get('orders/{order}', [AdminOrderController::class, 'show'])
                ->middleware('admin.permission:shop.orders.oversee');
            Route::match(['put', 'patch'], 'orders/{order}', [AdminOrderController::class, 'update'])
                ->middleware('admin.permission:shop.orders.oversee');
            Route::post('orders/{order}/payment', [AdminOrderController::class, 'updatePayment'])
                ->middleware('admin.permission:shop.payments.verify');
            Route::post('orders/{order}/refund', [AdminOrderController::class, 'refund'])
                ->middleware('admin.permission:shop.payments.verify');
        });
    });
});
