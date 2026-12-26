<?php

namespace App\Http\Controllers\Admin;

use App\Enums\Ad\AdCampaignObjectiveEnum;
use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdCreativeStatusEnum;
use App\Enums\Ad\AdCtaTypeEnum;
use App\Enums\Ad\AdEventTypeEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Enums\Ad\BrandPartnerStatusEnum;
use App\Enums\Ad\LiveAdTakeModeEnum;
use App\Enums\Ad\LiveAdTakeStatusEnum;
use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardSectionTypeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Enums\Common\StatusEnum;
use App\Enums\Content\HeroSliderCtaTypeEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Enums\Event\ShotPositionEnum;
use App\Enums\Notification\AdminNotificationTypeEnum;
use App\Enums\Post\PostDistributionEnum;
use App\Enums\Push\PushNotificationStatusEnum;
use App\Enums\Push\PushTargetTypeEnum;
use App\Enums\Push\PushTriggeredByEnum;
use App\Enums\Shop\OrderStatusEnum;
use App\Enums\Shop\PaymentMethodEnum;
use App\Enums\Shop\PaymentStatusEnum;
use App\Enums\Shop\ProductDiscountTypeEnum;
use App\Enums\Stats\StatsBucketEnum;
use App\Enums\Support\SupportMessageStatusEnum;
use App\Enums\SystemSetting\SystemSettingGroupEnum;
use App\Enums\Tournament\GroupModeEnum;
use App\Enums\Tournament\TournamentInterestCampaignStatusEnum;
use App\Enums\Tournament\TournamentInterestCustomFieldTypeEnum;
use App\Enums\Tournament\TournamentInterestFormFieldEnum;
use App\Enums\Tournament\TournamentInterestSubmissionStatusEnum;
use App\Enums\Tournament\TournamentScheduleWindowEnum;
use App\Enums\Tournament\TournamentTypeEnum;
use App\Enums\User\ActivePlatformEnum;
use App\Enums\User\BattingStyleEnum;
use App\Enums\User\BowlingStyleEnum;
use App\Enums\User\PlayingRoleEnum;
use App\Enums\User\RoleGuardEnum;
use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Models\Role;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class EnumController extends Controller
{
    use BaseControllerTrait;

    /**
     * Return all enum options for admin (value + label), categorized by type.
     * Use for dynamic dropdowns in backoffice.
     */
    public function index(): JsonResponse
    {
        $enums = Cache::remember('admin:enums:v25', 600, fn () => $this->buildEnums());

        return $this->success($enums);
    }

    /**
     * @return array<string, mixed>
     */
    private function buildEnums(): array
    {
        return [
            'user_type' => $this->toOptions(UserTypeEnum::cases(), [UserTypeEnum::SYSTEM]),
            'user_status' => $this->toOptions(UserStatusEnum::cases()),
            'active_platform' => $this->toOptions(ActivePlatformEnum::cases()),
            'status' => $this->toOptions(StatusEnum::cases()),
            'hero_slider_cta_type' => $this->toOptions(HeroSliderCtaTypeEnum::cases()),
            'post_distribution' => $this->toOptions(PostDistributionEnum::cases()),
            'brand_partner_status' => $this->toOptions(BrandPartnerStatusEnum::cases()),
            'ad_campaign_status' => $this->toOptions(AdCampaignStatusEnum::cases()),
            'ad_campaign_objective' => $this->toOptions(AdCampaignObjectiveEnum::cases()),
            'ad_product_family' => $this->toOptions(AdProductFamilyEnum::cases()),
            'ad_creative_status' => $this->toOptions(AdCreativeStatusEnum::cases()),
            'ad_cta_type' => $this->toOptions(AdCtaTypeEnum::cases()),
            'ad_event_type' => $this->toOptions(AdEventTypeEnum::cases()),
            'ad_surface' => $this->toOptions(AdSurfaceEnum::cases()),
            'live_ad_take_mode' => $this->toOptions(LiveAdTakeModeEnum::cases()),
            'live_ad_take_status' => $this->toOptions(LiveAdTakeStatusEnum::cases()),
            'playing_role' => $this->toOptions(PlayingRoleEnum::cases()),
            'bowling_style' => $this->toOptions(BowlingStyleEnum::cases()),
            'batting_style' => $this->toOptions(BattingStyleEnum::cases()),
            'order_status' => $this->toOptions(OrderStatusEnum::cases()),
            'support_message_status' => $this->toOptions(SupportMessageStatusEnum::cases()),
            'payment_status' => $this->toOptions(PaymentStatusEnum::cases()),
            'payment_method' => $this->toOptions(PaymentMethodEnum::cases()),
            'product_discount_type' => $this->toOptions(ProductDiscountTypeEnum::cases()),
            'system_setting_group' => $this->toOptions(SystemSettingGroupEnum::cases()),
            'tournament_type' => $this->toOptions(TournamentTypeEnum::cases()),
            'stats_bucket' => $this->toOptions(StatsBucketEnum::cases()),
            'tournament_schedule_window' => $this->toOptions(TournamentScheduleWindowEnum::cases()),
            'group_mode' => $this->toOptions(GroupModeEnum::cases()),
            'match_status' => $this->toOptions(MatchStatusEnum::cases()),
            'award_show_status' => $this->toOptions(AwardShowStatusEnum::cases()),
            'award_decision_mode' => $this->toOptions(AwardDecisionModeEnum::cases()),
            'award_section_type' => $this->toOptions(AwardSectionTypeEnum::cases()),
            'tournament_interest_campaign_status' => $this->toOptions(TournamentInterestCampaignStatusEnum::cases()),
            'tournament_interest_submission_status' => $this->toOptions(TournamentInterestSubmissionStatusEnum::cases()),
            'tournament_interest_form_field' => $this->toOptions(TournamentInterestFormFieldEnum::cases()),
            'tournament_interest_custom_field_type' => $this->toOptions(TournamentInterestCustomFieldTypeEnum::cases()),
            'shot_position' => $this->toOptions(ShotPositionEnum::cases()),
            'notification_type' => $this->toOptions(AdminNotificationTypeEnum::cases()),
            'push_notification_status' => $this->toOptions(PushNotificationStatusEnum::cases()),
            'push_triggered_by' => $this->toOptions(PushTriggeredByEnum::cases()),
            'push_target_type' => $this->toOptions(PushTargetTypeEnum::cases()),
            'admin_roles' => Role::forGuard(RoleGuardEnum::ADMIN->value)->orderBy('name')->get()->map(fn (Role $r) => [
                'value' => (string) $r->id,
                'label' => $r->name,
                'slug' => $r->slug,
            ])->values()->all(),
        ];
    }

    /**
     * @param  array<int, \BackedEnum>  $cases
     * @param  array<int, \BackedEnum>  $exclude
     * @return array<int, array{value: string, label: string}>
     */
    private function toOptions(array $cases, array $exclude = []): array
    {
        $options = [];

        foreach ($cases as $case) {
            if (in_array($case, $exclude, true)) {
                continue;
            }

            $options[] = [
                'value' => $case->value,
                'label' => method_exists($case, 'label') ? $case->label() : $case->value,
            ];
        }

        return $options;
    }
}
