<?php

namespace App\Services\Ad;

use App\Enums\Ad\AdSurfaceEnum;
use App\Models\User;
use App\Settings\AdsSettings;
use App\Support\Ad\VodAdViewerPayload;
use App\Support\Ad\VodMidrollCueScheduler;
use Illuminate\Http\Request;

/**
 * Resolve automatic Watch VOD ads (highlight / entertainment) for detail bootstrap.
 */
class VodAdResolver
{
    public function __construct(
        private readonly AdEligibilityService $eligibility,
        private readonly AdsSettings $adsSettings,
    ) {}

    /**
     * @return array{
     *     preroll: array<string, mixed>|null,
     *     overlay: array<string, mixed>|null,
     *     midroll: array<string, mixed>|null,
     *     midroll_cues_sec: list<int>,
     *     midroll_cues_auto: bool,
     *     midroll_policy: array{
     *         interval_sec: int,
     *         min_duration_sec: int,
     *         tail_buffer_sec: int,
     *         max_cues: int,
     *         min_first_cue_sec: int,
     *         min_gap_sec: int
     *     }|null
     * }|null
     */
    public function resolveForHighlight(
        Request $request,
        bool $adsAllowed,
        ?int $durationSeconds = null,
        ?array $midrollCueOverrides = null,
        bool $midrollEligible = true,
    ): ?array {
        return $this->resolveBundle(
            $request,
            $adsAllowed,
            AdSurfaceEnum::HighlightPreroll,
            AdSurfaceEnum::HighlightOverlay,
            AdSurfaceEnum::HighlightMidroll,
            $durationSeconds,
            $midrollCueOverrides,
            $midrollEligible,
        );
    }

    /**
     * @return array{
     *     preroll: array<string, mixed>|null,
     *     overlay: array<string, mixed>|null,
     *     midroll: array<string, mixed>|null,
     *     midroll_cues_sec: list<int>,
     *     midroll_cues_auto: bool,
     *     midroll_policy: array{
     *         interval_sec: int,
     *         min_duration_sec: int,
     *         tail_buffer_sec: int,
     *         max_cues: int,
     *         min_first_cue_sec: int,
     *         min_gap_sec: int
     *     }|null
     * }|null
     */
    public function resolveForEntertainment(
        Request $request,
        bool $adsAllowed,
        ?int $durationSeconds = null,
        ?array $midrollCueOverrides = null,
        bool $midrollEligible = true,
    ): ?array {
        return $this->resolveBundle(
            $request,
            $adsAllowed,
            AdSurfaceEnum::EntertainmentPreroll,
            AdSurfaceEnum::EntertainmentOverlay,
            AdSurfaceEnum::EntertainmentMidroll,
            $durationSeconds,
            $midrollCueOverrides,
            $midrollEligible,
        );
    }

    /**
     * Detail routes require auth:api. Global kill / content ads_allowed → null.
     *
     * @param  list<int|float|string>|null  $midrollCueOverrides  null = defaults; [] = none
     * @return array{
     *     preroll: array<string, mixed>|null,
     *     overlay: array<string, mixed>|null,
     *     midroll: array<string, mixed>|null,
     *     midroll_cues_sec: list<int>,
     *     midroll_cues_auto: bool,
     *     midroll_policy: array{
     *         interval_sec: int,
     *         min_duration_sec: int,
     *         tail_buffer_sec: int,
     *         max_cues: int,
     *         min_first_cue_sec: int,
     *         min_gap_sec: int
     *     }|null
     * }|null
     */
    private function resolveBundle(
        Request $request,
        bool $adsAllowed,
        AdSurfaceEnum $prerollSurface,
        AdSurfaceEnum $overlaySurface,
        AdSurfaceEnum $midrollSurface,
        ?int $durationSeconds,
        ?array $midrollCueOverrides,
        bool $midrollEligible,
    ): ?array {
        $user = $request->user();
        if (! $user instanceof User || ! $adsAllowed || ! $this->eligibility->adsEnabled()) {
            return null;
        }

        $ctx = $this->viewerContext($request, $user);

        $prerollCreative = $this->eligibility->pickCreativeForSurface($prerollSurface, $ctx);
        $exclude = $prerollCreative ? [(int) $prerollCreative->id] : [];

        $overlayCreative = $this->eligibility->pickCreativeForSurface(
            $overlaySurface,
            $ctx,
            excludeCreativeIds: $exclude,
        );
        if ($overlayCreative) {
            $exclude[] = (int) $overlayCreative->id;
        }

        $midrollCreative = null;
        $cues = [];
        $cuesAuto = false;
        $policyWire = null;

        if ($midrollEligible) {
            // Prefer a distinct creative; fall back if inventory is only the preroll/overlay creative.
            $midrollCreative = $this->eligibility->pickCreativeForSurface(
                $midrollSurface,
                $ctx,
                excludeCreativeIds: $exclude,
            );
            if (! $midrollCreative && $exclude !== []) {
                $midrollCreative = $this->eligibility->pickCreativeForSurface($midrollSurface, $ctx);
            }

            $policy = $this->adsSettings->vodMidrollCuePolicy();
            $cuesAuto = VodMidrollCueScheduler::usesAutoDefaults($midrollCueOverrides);
            $cues = VodMidrollCueScheduler::resolve(
                $midrollCueOverrides,
                $durationSeconds,
                $policy,
            );
            // When auto defaults and duration was unknown server-side, client schedules from this.
            if ($cuesAuto) {
                $policyWire = [
                    'interval_sec' => $policy['intervalSec'],
                    'min_duration_sec' => $policy['minDurationSec'],
                    'tail_buffer_sec' => $policy['tailBufferSec'],
                    'max_cues' => $policy['maxCues'],
                    'min_first_cue_sec' => $policy['minFirstCueSec'],
                    'min_gap_sec' => $policy['minGapSec'],
                ];
            }
        }

        return [
            'preroll' => VodAdViewerPayload::fromCreative($prerollCreative, $prerollSurface),
            'overlay' => VodAdViewerPayload::fromCreative($overlayCreative, $overlaySurface),
            'midroll' => VodAdViewerPayload::fromCreative($midrollCreative, $midrollSurface),
            'midroll_cues_sec' => $cues,
            'midroll_cues_auto' => $cuesAuto,
            'midroll_policy' => $policyWire,
        ];
    }

    /**
     * @return array{platform?: string|null, country?: string|null}
     */
    private function viewerContext(Request $request, User $user): array
    {
        $platform = strtolower((string) ($request->header('X-Platform') ?: $request->query('platform', 'web')));
        $country = $request->header('X-Country')
            ?: $request->query('country')
            ?: ($user->country ?? null);

        return [
            'platform' => $platform !== '' ? $platform : null,
            'country' => $country ? strtoupper((string) $country) : null,
        ];
    }
}
