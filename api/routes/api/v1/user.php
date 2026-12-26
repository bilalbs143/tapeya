<?php

use App\Http\Controllers\Admin\CountryController;
use App\Http\Controllers\Admin\GraphicThemeController;
use App\Http\Controllers\User\AdditionalRunsController;
use App\Http\Controllers\User\AdEventController;
use App\Http\Controllers\User\Auth\UserAuthController;
use App\Http\Controllers\User\AwardController;
use App\Http\Controllers\User\DeviceTokenController;
use App\Http\Controllers\User\DramaEpisodeCommentController;
use App\Http\Controllers\User\DramaEpisodeController;
use App\Http\Controllers\User\DramaSerialController;
use App\Http\Controllers\User\EnumController;
use App\Http\Controllers\User\FeedController;
use App\Http\Controllers\User\HashtagController;
use App\Http\Controllers\User\HeroSliderController;
use App\Http\Controllers\User\HighlightController;
use App\Http\Controllers\User\InningsLifecycleController;
use App\Http\Controllers\User\InterestCampaignController;
use App\Http\Controllers\User\LiveBroadcastController;
use App\Http\Controllers\User\LiveScoreController;
use App\Http\Controllers\User\LiveStreamCommentController;
use App\Http\Controllers\User\LiveStreamController;
use App\Http\Controllers\User\LiveStreamHeartController;
use App\Http\Controllers\User\MatchAnalyticsSettingsController;
use App\Http\Controllers\User\MatchBreakController;
use App\Http\Controllers\User\MatchCaptainController;
use App\Http\Controllers\User\MatchCreaseController;
use App\Http\Controllers\User\MatchFeedController;
use App\Http\Controllers\User\MatchGraphicSessionController;
use App\Http\Controllers\User\MatchLifecycleController;
use App\Http\Controllers\User\MatchNoteController;
use App\Http\Controllers\User\MatchPlayerOfMatchController;
use App\Http\Controllers\User\MatchSquadController;
use App\Http\Controllers\User\MatchSubstituteController;
use App\Http\Controllers\User\MatchTossController;
use App\Http\Controllers\User\MatchWicketKeeperController;
use App\Http\Controllers\User\MyMatchController;
use App\Http\Controllers\User\NotificationController;
use App\Http\Controllers\User\PlayerStatsController;
use App\Http\Controllers\User\PlayingElevenController;
use App\Http\Controllers\User\PostCommentController;
use App\Http\Controllers\User\PostController;
use App\Http\Controllers\User\PostInteractionController;
use App\Http\Controllers\User\PostMultipartController;
use App\Http\Controllers\User\PostViewController;
use App\Http\Controllers\User\ProfileController;
use App\Http\Controllers\User\QuickMatchController;
use App\Http\Controllers\User\RankingController;
use App\Http\Controllers\User\ScorecardController;
use App\Http\Controllers\User\Shop\BrandController;
use App\Http\Controllers\User\Shop\CartController;
use App\Http\Controllers\User\Shop\CategoryController;
use App\Http\Controllers\User\Shop\OrderController;
use App\Http\Controllers\User\Shop\ProductController;
use App\Http\Controllers\User\Shop\ShippingQuoteController;
use App\Http\Controllers\User\Shop\VendorApplyController;
use App\Http\Controllers\User\Shop\VendorController as UserVendorController;
use App\Http\Controllers\User\SignedGraphicSessionController;
use App\Http\Controllers\User\StaticPageController;
use App\Http\Controllers\User\SuperOverController;
use App\Http\Controllers\User\SupportMessageController;
use App\Http\Controllers\User\SystemSettingController;
use App\Http\Controllers\User\TeamController;
use App\Http\Controllers\User\TournamentController;
use App\Http\Controllers\User\TournamentMatchController;
use App\Http\Controllers\User\TournamentReactionController;
use App\Http\Controllers\User\TournamentStatsController;
use App\Http\Controllers\User\TournamentTeamController;
use App\Http\Controllers\User\UserActivePlatformController;
use App\Http\Controllers\User\UserClientContextController;
use App\Http\Controllers\User\UserFollowController;
use App\Http\Controllers\User\UserLookupController;
use App\Http\Controllers\User\UserMediaController;
use App\Http\Controllers\User\UserProfileController;
use App\Http\Controllers\User\UserSafetyController;
use App\Http\Controllers\User\UserTeamController;
use App\Http\Controllers\Vendor\Shop\BrandController as VendorBrandController;
use App\Http\Controllers\Vendor\Shop\CategoryController as VendorCategoryController;
use App\Http\Controllers\Vendor\Shop\DashboardController as VendorDashboardController;
use App\Http\Controllers\Vendor\Shop\OrderController as VendorOrderController;
use App\Http\Controllers\Vendor\Shop\ProductController as VendorProductController;
use App\Http\Controllers\Vendor\Shop\StoreController as VendorStoreController;
use Illuminate\Support\Facades\Route;

// Pre-login boot only (OTP allowlists / app versions). Not a product surface.
Route::get('system-settings', [SystemSettingController::class, 'index']);

// OBS / vMix graphics — authenticated by signed token, not Sanctum.
Route::get('graphic-sessions/access/{token}', [SignedGraphicSessionController::class, 'showByToken'])
    ->where('token', '\d+-\d+-[a-f0-9]{64}');

Route::prefix('auth')->group(function () {
    // IP throttle → Turnstile → global (custom middleware; not throttle:* — priority would reorder it).
    Route::post('/register', [UserAuthController::class, 'register'])->middleware([
        'throttle:auth-register-ip',
        'turnstile',
        'auth-register-global',
    ]);
    Route::post('/request-otp', [UserAuthController::class, 'requestOtp'])->middleware(['throttle:auth-otp', 'turnstile']);
    Route::post('/verify-otp', [UserAuthController::class, 'verifyOtp'])->middleware('throttle:auth-verify');
    Route::post('/logout', [UserAuthController::class, 'logout'])->middleware('auth:api');
});

Route::middleware(['auth:api', 'touch.last_active'])->group(function () {
    Route::get('/me', [UserAuthController::class, 'me']);
    Route::post('device-tokens', [DeviceTokenController::class, 'store']);
    Route::put('client-context', [UserClientContextController::class, 'update']);
    // Alias for older app builds — prefer client-context for new work.
    Route::put('active-platform', [UserActivePlatformController::class, 'update']);
    Route::delete('profile', [ProfileController::class, 'destroy']);
    Route::match(['patch', 'post'], 'profile', [ProfileController::class, 'update']);

    Route::get('enums', [EnumController::class, 'index']);
    Route::get('hero-sliders', [HeroSliderController::class, 'index']);
    Route::get('static-pages/{slug}', [StaticPageController::class, 'show'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    Route::get('interest-campaigns/sidebar', [InterestCampaignController::class, 'sidebar']);

    Route::prefix('shop')->group(function () {
        Route::get('vendors', [UserVendorController::class, 'index']);
        Route::get('vendors/{vendor:slug}', [UserVendorController::class, 'show']);
        Route::get('vendors/{vendor:slug}/products/{product}', [ProductController::class, 'showForVendor']);
        Route::get('products', [ProductController::class, 'index']);
        Route::get('products/{product}', [ProductController::class, 'show']);
        Route::get('brands', [BrandController::class, 'index']);
        Route::get('brands/{brand}', [BrandController::class, 'show']);
        Route::get('categories', [CategoryController::class, 'index']);
        Route::get('categories/{category}', [CategoryController::class, 'show']);
    });

    Route::post('ads/events', [AdEventController::class, 'store'])->middleware('throttle:120,1');
    Route::get('live/streams/{stream}', [LiveStreamController::class, 'show'])->middleware('throttle:60,1');
    // Mid-take join / reconnect without reloading full stream show.
    Route::get('live/streams/{stream}/active-take', [LiveStreamController::class, 'activeTake'])
        ->middleware('throttle:60,1');

    Route::get('feed', [FeedController::class, 'explore']);
    Route::get('feed/following', [FeedController::class, 'following']);
    Route::get('feed/mine', [FeedController::class, 'mine']);
    Route::get('feed/saved', [FeedController::class, 'saved']);
    Route::get('posts/{post}', [FeedController::class, 'show']);
    Route::get('posts/{post}/comments', [PostCommentController::class, 'index']);
    Route::get('posts/{post}/comments/{comment}/replies', [PostCommentController::class, 'replies']);
    Route::post('posts', [FeedController::class, 'store']);
    Route::post('posts/{post}/repost', [FeedController::class, 'repost']);
    Route::patch('posts/{post}', [PostController::class, 'update']);
    Route::delete('posts/{post}', [PostController::class, 'destroy']);
    Route::post('posts/{post}/like', [PostInteractionController::class, 'like']);
    Route::delete('posts/{post}/like', [PostInteractionController::class, 'unlike']);
    Route::post('posts/{post}/save', [PostInteractionController::class, 'save']);
    Route::delete('posts/{post}/save', [PostInteractionController::class, 'unsave']);
    Route::post('posts/{post}/share', [PostInteractionController::class, 'share']);
    Route::post('posts/{post}/views', [PostViewController::class, 'store']);
    Route::post('posts/{post}/report', [PostInteractionController::class, 'report']);
    Route::post('posts/{post}/comments', [PostCommentController::class, 'store']);
    Route::delete('posts/{post}/comments/{comment}', [PostCommentController::class, 'destroy']);
    Route::post('posts/{post}/comments/{comment}/like', [PostCommentController::class, 'like']);
    Route::delete('posts/{post}/comments/{comment}/like', [PostCommentController::class, 'unlike']);

    Route::get('reels/feed', [PostController::class, 'feed']);
    Route::get('reels/trending', [PostController::class, 'trending']);
    Route::get('reels/search', [PostController::class, 'search']);
    Route::get('reels/mine', [PostController::class, 'mine']);
    Route::get('reels/saved', [PostController::class, 'saved']);
    Route::get('reels/feed/following', [PostController::class, 'following']);
    Route::get('reels/{post}', [PostController::class, 'show']);
    Route::post('reels', [PostController::class, 'store']);
    Route::patch('reels/{post}', [PostController::class, 'update']);
    Route::delete('reels/{post}', [PostController::class, 'destroy']);
    Route::post('reels/{post}/upload/init', [PostMultipartController::class, 'initiate']);
    Route::get('reels/{post}/upload/status', [PostMultipartController::class, 'status']);
    Route::post('reels/{post}/upload/part', [PostMultipartController::class, 'part']);
    Route::post('reels/{post}/upload/complete', [PostMultipartController::class, 'complete']);
    Route::post('reels/{post}/upload/abort', [PostMultipartController::class, 'abort']);

    Route::get('users/search', [UserFollowController::class, 'search'])->middleware('throttle:60,1');
    Route::get('users/lookup', [UserLookupController::class, 'index'])->middleware('throttle:60,1');
    Route::get('users/suggestions', [UserFollowController::class, 'suggestions']);
    Route::get('users/{user}/profile', [UserProfileController::class, 'show']);
    Route::get('users/{user}/reels', [PostController::class, 'forUser']);
    Route::get('users/{user}/posts', [PostController::class, 'forUserPosts']);
    Route::get('users/{user}/stats', [PlayerStatsController::class, 'show']);
    Route::get('users/{user}/ranking-position', [PlayerStatsController::class, 'rankingPosition']);
    Route::get('users/{user}/recent-matches', [PlayerStatsController::class, 'recentMatches']);
    Route::get('users/{user}/teams', [UserTeamController::class, 'index']);
    Route::get('users/{user}/followers', [UserFollowController::class, 'followers']);
    Route::get('users/{user}/following', [UserFollowController::class, 'followingUsers']);
    Route::post('users/{user}/follow', [UserFollowController::class, 'follow']);
    Route::delete('users/{user}/follow', [UserFollowController::class, 'unfollow']);
    Route::post('users/{user}/block', [UserSafetyController::class, 'block']);
    Route::delete('users/{user}/block', [UserSafetyController::class, 'unblock']);
    Route::post('users/{user}/report', [UserSafetyController::class, 'report']);
    Route::post('me/accept-terms', [UserSafetyController::class, 'acceptTerms']);

    Route::get('hashtags/search', [HashtagController::class, 'search']);
    Route::get('hashtags/{name}/reels', [HashtagController::class, 'reels'])->where('name', '[A-Za-z0-9_]+');

    Route::get('notifications', [NotificationController::class, 'index']);
    Route::patch('notifications/read-all', [NotificationController::class, 'markAllAsRead']);
    Route::patch('notifications/{id}/read', [NotificationController::class, 'markAsRead']);
    Route::delete('notifications', [NotificationController::class, 'flush']);

    Route::get('highlights', [HighlightController::class, 'index']);
    Route::get('highlights/{highlight}', [HighlightController::class, 'show']);
    Route::post('highlights/{highlight}/like', [HighlightController::class, 'like']);
    Route::post('highlights/{highlight}/dislike', [HighlightController::class, 'dislike']);
    Route::post('highlights/{highlight}/share', [HighlightController::class, 'share']);

    Route::get('drama-serials', [DramaSerialController::class, 'index']);
    Route::get('drama-serials/{drama_serial}', [DramaSerialController::class, 'show']);
    Route::get('drama-episodes/{drama_episode}', [DramaEpisodeController::class, 'show']);
    Route::post('drama-episodes/{drama_episode}/like', [DramaEpisodeController::class, 'like']);
    Route::post('drama-episodes/{drama_episode}/dislike', [DramaEpisodeController::class, 'dislike']);
    Route::post('drama-episodes/{drama_episode}/share', [DramaEpisodeController::class, 'share']);
    Route::get('drama-episodes/{drama_episode}/comments', [DramaEpisodeCommentController::class, 'index']);
    Route::get('drama-episodes/{drama_episode}/comments/{comment}/replies', [DramaEpisodeCommentController::class, 'replies']);
    Route::post('drama-episodes/{drama_episode}/comments', [DramaEpisodeCommentController::class, 'store']);
    Route::delete('drama-episodes/{drama_episode}/comments/{comment}', [DramaEpisodeCommentController::class, 'destroy']);
    Route::post('drama-episodes/{drama_episode}/comments/{comment}/like', [DramaEpisodeCommentController::class, 'like']);
    Route::delete('drama-episodes/{drama_episode}/comments/{comment}/like', [DramaEpisodeCommentController::class, 'unlike']);

    Route::get('rankings', [RankingController::class, 'index']);

    Route::get('teams', [TeamController::class, 'index']);
    Route::post('teams', [TeamController::class, 'store']);
    Route::put('teams/{team}', [TeamController::class, 'update']);
    Route::get('teams/{team}/squad', [TeamController::class, 'showSquad']);
    Route::post('teams/{team}/squad', [TeamController::class, 'storeSquad']);

    Route::get('tournaments', [TournamentController::class, 'index']);
    Route::post('tournaments', [TournamentController::class, 'store']);
    Route::get('tournaments/{tournament}', [TournamentController::class, 'show']);
    Route::patch('tournaments/{tournament}', [TournamentController::class, 'update']);
    Route::post('tournaments/{tournament}/like', [TournamentReactionController::class, 'like']);
    Route::post('tournaments/{tournament}/dislike', [TournamentReactionController::class, 'dislike']);
    Route::post('tournaments/{tournament}/share', [TournamentReactionController::class, 'share']);
    Route::get('tournaments/{tournament}/teams', [TournamentTeamController::class, 'index']);
    Route::get('tournaments/{tournament}/squad-occupancy', [TournamentTeamController::class, 'squadOccupancy']);
    Route::post('tournaments/{tournament}/teams', [TournamentTeamController::class, 'store']);
    Route::patch('tournaments/{tournament}/teams/{team}', [TournamentTeamController::class, 'update']);
    Route::delete('tournaments/{tournament}/teams/{team}', [TournamentTeamController::class, 'destroy']);
    Route::get('tournaments/{tournament}/teams/{team}/squad', [TournamentTeamController::class, 'showSquad']);
    Route::put('tournaments/{tournament}/teams/{team}/squad', [TournamentTeamController::class, 'updateSquad']);
    Route::delete('tournaments/{tournament}/teams/{team}/squad', [TournamentTeamController::class, 'resetSquad']);
    Route::get('tournaments/{tournament}/standings', [TournamentStatsController::class, 'standings']);
    Route::get('tournaments/{tournament}/season-stats', [TournamentStatsController::class, 'seasonStats']);
    Route::get('tournaments/{tournament}/matches', [TournamentMatchController::class, 'index']);
    Route::post('tournaments/{tournament}/matches', [TournamentMatchController::class, 'store']);
    Route::post('tournaments/{tournament}/fixtures/generate', [TournamentMatchController::class, 'generate']);

    Route::get('quick-matches', [QuickMatchController::class, 'index']);
    Route::post('quick-matches', [QuickMatchController::class, 'store']);
    Route::get('quick-matches/{quickMatch}', [QuickMatchController::class, 'show']);
    Route::patch('quick-matches/{quickMatch}', [QuickMatchController::class, 'update']);
    Route::post('quick-matches/{quickMatch}/teams/{team}/players', [QuickMatchController::class, 'addPlayer'])
        ->middleware('throttle:30,1');
    Route::delete('quick-matches/{quickMatch}/teams/{team}/players/{user}', [QuickMatchController::class, 'removePlayer']);

    /** Scorer hub — quick owned ∪ tournament staff fixtures (Score Match Day / My Matches). */
    Route::get('my-matches', [MyMatchController::class, 'index']);

    /** Public scorecard feed (open tournaments), paginated. Declared before matches/{match}. */
    Route::get('matches/feed', [MatchFeedController::class, 'index']);
    Route::get('matches/{match}', [TournamentMatchController::class, 'show']);
    Route::patch('matches/{match}', [TournamentMatchController::class, 'update']);
    Route::delete('matches/{match}', [TournamentMatchController::class, 'destroy']);
    Route::get('graphic-themes', [GraphicThemeController::class, 'index']);
    Route::get('matches/{match}/graphic-session', [MatchGraphicSessionController::class, 'show']);
    Route::match(['put', 'patch'], 'matches/{match}/graphic-session', [MatchGraphicSessionController::class, 'upsert']);
    Route::get('matches/{match}/graphic-session/signed-url', [MatchGraphicSessionController::class, 'signedUrl']);
    Route::patch('matches/{match}/crease', [MatchCreaseController::class, 'update']);
    Route::patch('matches/{match}/toss', [MatchTossController::class, 'update']);
    Route::patch('matches/{match}/player-of-match', [MatchPlayerOfMatchController::class, 'update']);
    Route::post('matches/{match}/end', [MatchLifecycleController::class, 'end']);
    Route::post('matches/{match}/declare-result', [MatchLifecycleController::class, 'declareResult']);
    Route::post('matches/{match}/target-revision', [MatchLifecycleController::class, 'reviseTarget']);
    Route::post('matches/{match}/innings/{innings}/end', [InningsLifecycleController::class, 'end']);
    Route::post('matches/{match}/super-over', [SuperOverController::class, 'store']);
    Route::delete('matches/{match}/super-over', [SuperOverController::class, 'destroy']);
    Route::post('matches/{match}/finish-tie', [SuperOverController::class, 'finishTie']);
    Route::patch('matches/{match}/analytics-settings', [MatchAnalyticsSettingsController::class, 'update']);
    Route::get('matches/{match}/breaks', [MatchBreakController::class, 'index']);
    Route::post('matches/{match}/breaks', [MatchBreakController::class, 'store']);
    Route::patch('matches/{match}/breaks/{break}', [MatchBreakController::class, 'update']);
    Route::get('matches/{match}/notes', [MatchNoteController::class, 'index']);
    Route::post('matches/{match}/notes', [MatchNoteController::class, 'store']);
    Route::delete('matches/{match}/notes/{note}', [MatchNoteController::class, 'destroy']);
    Route::get('matches/{match}/teams/{team}/squad', [MatchSquadController::class, 'show']);
    Route::post('matches/{match}/teams/{team}/squad', [MatchSquadController::class, 'store']);
    Route::get('matches/{match}/teams/{team}/playing-eleven', [PlayingElevenController::class, 'show']);
    Route::post('matches/{match}/teams/{team}/playing-eleven', [PlayingElevenController::class, 'store']);
    Route::patch('matches/{match}/wicket-keeper', [MatchWicketKeeperController::class, 'update']);
    Route::patch('matches/{match}/captain', [MatchCaptainController::class, 'update']);
    Route::post('matches/{match}/substitutes', [MatchSubstituteController::class, 'store']);
    Route::post('matches/{match}/innings/{innings}/additional-runs', [AdditionalRunsController::class, 'store']);

    Route::middleware('throttle:60,1')->group(function () {
        Route::get('matches/{match}/match-state', [ScorecardController::class, 'matchState']);
        Route::get('matches/{match}/scorecard', [ScorecardController::class, 'scorecard']);
        Route::get('matches/{match}/player-stats', [ScorecardController::class, 'playerStats']);
    });
    Route::middleware('throttle:90,1')->group(function () {
        Route::post('matches/{match}/innings/{innings}/balls', [ScorecardController::class, 'storeBall']);
        Route::patch('matches/{match}/innings/{innings}/balls/{ball}', [ScorecardController::class, 'updateBall']);
        Route::delete('matches/{match}/innings/{innings}/balls/last', [ScorecardController::class, 'deleteLastBall']);
        Route::delete('matches/{match}/innings/{innings}/balls/{ball}', [ScorecardController::class, 'deleteBall']);
    });

    Route::get('live/matches', [LiveStreamController::class, 'index']);
    Route::get('live/scores', [LiveScoreController::class, 'index']);
    Route::get('live/streams/{stream}/live-comments', [LiveStreamCommentController::class, 'index']);
    Route::post('live/streams/{stream}/live-comments', [LiveStreamCommentController::class, 'store']);
    Route::post('live/streams/{stream}/live-hearts', [LiveStreamHeartController::class, 'store']);

    Route::post('live/broadcasts/accept-terms', [LiveBroadcastController::class, 'acceptTerms']);
    Route::post('live/broadcasts', [LiveBroadcastController::class, 'store']);
    Route::get('live/broadcasts/{stream}', [LiveBroadcastController::class, 'show']);
    Route::post('live/broadcasts/{stream}/start', [LiveBroadcastController::class, 'start']);
    Route::post('live/broadcasts/{stream}/end', [LiveBroadcastController::class, 'end']);
    Route::post('live/broadcasts/{stream}/thumbnail', [LiveBroadcastController::class, 'uploadThumbnail']);
    Route::delete('live/broadcasts/{stream}/thumbnail', [LiveBroadcastController::class, 'deleteThumbnail']);

    Route::prefix('shop')->group(function () {
        Route::post('vendor/apply', [VendorApplyController::class, 'store']);

        Route::prefix('vendor')->group(function () {
            Route::middleware('vendor:read')->group(function () {
                Route::get('dashboard', [VendorDashboardController::class, 'show']);
                Route::get('store', [VendorStoreController::class, 'show']);
                Route::get('products', [VendorProductController::class, 'index']);
                Route::get('products/{product}', [VendorProductController::class, 'show']);
                Route::get('orders', [VendorOrderController::class, 'index']);
                Route::get('orders/{vendorOrder}', [VendorOrderController::class, 'show']);
                Route::get('brands', [VendorBrandController::class, 'index']);
                Route::get('brands/{brand}', [VendorBrandController::class, 'show']);
                Route::get('categories', [VendorCategoryController::class, 'index']);
                Route::get('categories/{category}', [VendorCategoryController::class, 'show']);
            });

            Route::middleware('vendor')->group(function () {
                Route::patch('store', [VendorStoreController::class, 'update']);
                Route::post('products', [VendorProductController::class, 'store']);
                Route::match(['put', 'patch'], 'products/{product}', [VendorProductController::class, 'update']);
                Route::delete('products/{product}', [VendorProductController::class, 'destroy']);
                Route::post('orders/{vendorOrder}/status', [VendorOrderController::class, 'updateStatus']);
                Route::post('orders/{vendorOrder}/payment', [VendorOrderController::class, 'updatePayment']);
                Route::post('brands', [VendorBrandController::class, 'store']);
                Route::match(['put', 'patch'], 'brands/{brand}', [VendorBrandController::class, 'update']);
                Route::post('categories', [VendorCategoryController::class, 'store']);
                Route::match(['put', 'patch'], 'categories/{category}', [VendorCategoryController::class, 'update']);
            });
        });

        Route::get('shipping/quote', [ShippingQuoteController::class, 'show']);
        Route::get('cart', [CartController::class, 'show']);
        Route::post('cart/items', [CartController::class, 'addItem']);
        Route::patch('cart/items/{cartItem}', [CartController::class, 'updateItem']);
        Route::delete('cart/items/{cartItem}', [CartController::class, 'removeItem']);
        Route::post('orders', [OrderController::class, 'store']);
        Route::get('orders', [OrderController::class, 'index']);
        Route::get('orders/{order}', [OrderController::class, 'show']);
        Route::post('orders/{order}/cancel', [OrderController::class, 'cancel']);
    });

    Route::post('support/messages', [SupportMessageController::class, 'store']);
    Route::get('interest-campaigns/dialog', [InterestCampaignController::class, 'dialog']);
    Route::get('interest-campaigns/{slug}', [InterestCampaignController::class, 'show'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    Route::post('interest-campaigns/{slug}/submissions', [InterestCampaignController::class, 'store'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    // Fan Awards (docs/FAN_AWARDS_DESIGN.md §8). Browse on every platform; vote in the native app only.
    Route::get('awards', [AwardController::class, 'index']);
    Route::get('awards/{slug}', [AwardController::class, 'show'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    Route::get('awards/{slug}/me', [AwardController::class, 'me'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    Route::post('awards/{slug}/categories/{categoryId}/vote', [AwardController::class, 'vote'])
        ->where(['slug' => '[a-z0-9]+(?:-[a-z0-9]+)*', 'categoryId' => '[0-9]+'])
        ->middleware('throttle:award-vote');
    Route::get('countries', [CountryController::class, 'index']);
    Route::get('countries/cities', [CountryController::class, 'cities']);

    Route::post('media/{type}/{id}/{field}', [UserMediaController::class, 'upload']);
    Route::delete('media/{type}/{id}/{field}', [UserMediaController::class, 'delete']);
});
