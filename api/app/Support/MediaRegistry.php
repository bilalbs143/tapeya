<?php

namespace App\Support;

use App\Models\AwardCategory;
use App\Models\AwardShow;
use App\Models\AwardSponsor;
use App\Models\BrandPartner;
use App\Models\DramaEpisode;
use App\Models\DramaSerial;
use App\Models\HeroSlider;
use App\Models\Highlight;
use App\Models\LiveStream;
use App\Models\PostVideo;
use App\Models\Shop\Brand;
use App\Models\Shop\Category;
use App\Models\Shop\Product;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentInterestCampaign;
use App\Models\TournamentInterestSubmission;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Support\Post\PostVideoFormats;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * Registry that maps media type slugs to their Eloquent model and field config.
 *
 * Single-file field config keys:
 *   'dir'    — storage subdirectory
 *   'column' — model column that holds the relative path
 *
 * Multiple-file field config keys (set 'multiple' => true):
 *   'dir'               — storage subdirectory
 *   'relation'          — hasMany relation name on the owning model
 *   'relation_path_col' — column on the related model that stores the path
 */
class MediaRegistry
{
    /**
     * @return array<string, array{model: class-string<Model>, full_admin?: bool, fields: array<string, array<string, mixed>>}>
     */
    public static function types(): array
    {
        return [
            'award-show' => [
                'model' => AwardShow::class,
                'full_admin' => true,
                'fields' => [
                    'cover' => ['dir' => 'awards/covers', 'column' => 'cover_path'],
                    'stage_artwork' => ['dir' => 'awards/stage', 'column' => 'stage_artwork_path'],
                ],
            ],
            // Per-category stage artwork overrides the show's.
            'award-category' => [
                'model' => AwardCategory::class,
                'full_admin' => true,
                'fields' => [
                    'stage_artwork' => ['dir' => 'awards/stage', 'column' => 'stage_artwork_path'],
                ],
            ],
            'award-sponsor' => [
                'model' => AwardSponsor::class,
                'full_admin' => true,
                'fields' => [
                    'logo' => ['dir' => 'awards/sponsors', 'column' => 'logo_path'],
                ],
            ],
            'brand' => [
                'model' => Brand::class,
                'fields' => [
                    'logo' => ['dir' => 'shop/brands', 'column' => 'logo'],
                ],
            ],
            'brand-partner' => [
                'model' => BrandPartner::class,
                'fields' => [
                    'logo' => ['dir' => 'ads/brand-partners', 'column' => 'logo_path'],
                ],
            ],
            'category' => [
                'model' => Category::class,
                'fields' => [
                    'image' => ['dir' => 'shop/categories', 'column' => 'image'],
                ],
            ],
            'hero-slider' => [
                'model' => HeroSlider::class,
                'fields' => [
                    'image_mobile' => ['dir' => 'hero-sliders', 'column' => 'image_mobile'],
                    'image_desktop' => ['dir' => 'hero-sliders', 'column' => 'image_desktop'],
                ],
            ],
            'tournament' => [
                'model' => Tournament::class,
                'fields' => [
                    'display_image' => ['dir' => 'tournaments', 'column' => 'display_image'],
                    'cover_image' => ['dir' => 'tournaments', 'column' => 'cover_image'],
                ],
            ],
            'team' => [
                'model' => Team::class,
                'fields' => [
                    'logo' => ['dir' => 'teams', 'column' => 'logo'],
                ],
            ],
            'campaign' => [
                'model' => TournamentInterestCampaign::class,
                'fields' => [
                    // Form field is "logo" but DB column is "logo_path"
                    'logo' => ['dir' => 'interest-campaigns/logos', 'column' => 'logo_path'],
                ],
            ],
            'interest-submission' => [
                'model' => TournamentInterestSubmission::class,
                'fields' => [
                    'profile_picture' => [
                        'dir' => 'interest/profile-pictures',
                        'column' => 'profile_picture_path',
                        'file_rules' => ['required', 'image', 'max:5120'],
                    ],
                    'id_document' => [
                        'dir' => 'interest/id-documents',
                        'column' => 'id_document_path',
                        'file_rules' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
                    ],
                ],
            ],
            'match' => [
                'model' => TournamentMatch::class,
                'fields' => [
                    'thumbnail' => ['dir' => 'match-stream-thumbnails', 'column' => 'stream_thumbnail'],
                ],
            ],
            'live-stream' => [
                'model' => LiveStream::class,
                'fields' => [
                    'thumbnail' => ['dir' => 'match-stream-thumbnails', 'column' => 'stream_thumbnail'],
                ],
            ],
            'highlight' => [
                'model' => Highlight::class,
                'fields' => [
                    'thumbnail' => ['dir' => 'highlights', 'column' => 'thumbnail'],
                    'video' => [
                        'dir' => 'highlights/videos',
                        'column' => 'video',
                        'file_rules' => [
                            ...PostVideoFormats::fileRules(),
                            'max:102400',
                        ],
                    ],
                ],
            ],
            'drama-serial' => [
                'model' => DramaSerial::class,
                'fields' => [
                    'poster' => ['dir' => 'drama-serials', 'column' => 'poster'],
                ],
            ],
            'drama-episode' => [
                'model' => DramaEpisode::class,
                'fields' => [
                    'thumbnail' => ['dir' => 'drama-episodes', 'column' => 'thumbnail'],
                    'video' => [
                        'dir' => 'drama-episodes/videos',
                        'column' => 'video',
                        // No app-level size cap (PHP/nginx upload limits still apply).
                        'file_rules' => PostVideoFormats::fileRules(),
                    ],
                ],
            ],
            'product' => [
                'model' => Product::class,
                'fields' => [
                    'images' => [
                        'dir' => 'shop/products',
                        'multiple' => true,
                        'relation' => 'images',
                        'relation_path_col' => 'path',
                    ],
                ],
            ],
            'user' => [
                'model' => User::class,
                'fields' => [
                    'avatar' => ['dir' => 'users/avatars', 'column' => 'avatar'],
                ],
            ],
            'post_video' => [
                'model' => PostVideo::class,
                'fields' => [
                    'original' => [
                        'dir' => 'posts/videos/original',
                        'column' => 'original_path',
                        'file_rules' => PostVideoFormats::fileRules(),
                    ],
                    'thumbnail' => [
                        'dir' => 'posts/videos/thumbs',
                        'column' => 'thumbnail_path',
                        'file_rules' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
                    ],
                ],
            ],
        ];
    }

    /** Types Broadcast Operators may not touch, although they can reach the media endpoints. */
    public static function needsFullAdmin(string $type): bool
    {
        return self::types()[$type]['full_admin'] ?? false;
    }

    /**
     * Resolve a type+id+field to an Eloquent record and its field config.
     *
     * @return array{0: Model, 1: array<string, mixed>}
     *
     * @throws \InvalidArgumentException for unknown type or field slug
     * @throws ModelNotFoundException if the record is missing
     */
    public static function resolve(string $type, int $id, string $field): array
    {
        $types = self::types();

        if (! array_key_exists($type, $types)) {
            throw new \InvalidArgumentException("Unknown media type: {$type}");
        }

        $typeConfig = $types[$type];

        /** @var Model $record */
        $record = $typeConfig['model']::findOrFail($id);

        if (array_key_exists($field, $typeConfig['fields'])) {
            return [$record, $typeConfig['fields'][$field]];
        }

        // Campaign custom file fields resolve dynamically from the submission's campaign.
        // Fixed form file fields (profile_picture, id_document) are registered above.
        if ($type === 'interest-submission' && $record instanceof TournamentInterestSubmission) {
            $campaign = $record->campaign()->first();
            if ($campaign !== null && $campaign->customFileFieldEnabled($field)) {
                return [$record, [
                    'dir' => 'interest/custom-files/'.$field,
                    'storage' => 'custom_answers',
                    'file_rules' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
                ]];
            }
        }

        throw new \InvalidArgumentException("Unknown field '{$field}' for type '{$type}'.");
    }
}
