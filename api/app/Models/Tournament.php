<?php

namespace App\Models;

use App\Enums\Common\StatusEnum;
use App\Enums\Tournament\TournamentScheduleWindowEnum;
use App\Enums\Tournament\TournamentTypeEnum;
use App\Models\Relations\TournamentSquadPlayersRelation;
use App\Support\Media\MediaDisk;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;
use Spatie\QueryBuilder\AllowedFilter;

class Tournament extends BaseModel
{
    protected $table = 'tournaments';

    protected $fillable = [
        'organizer_id',
        'created_by',
        'tournament_name',
        'short_name',
        'tournament_type',
        'venue_name',
        'start_date',
        'end_date',
        'number_of_teams',
        'number_of_groups',
        'default_overs',
        'default_players_per_side',
        'country',
        'city',
        'status',
        'stream_provider',
        'display_image',
        'cover_image',
        'prize',
        'likes_count',
        'dislikes_count',
        'shares_count',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'tournament_type' => TournamentTypeEnum::class,
            'status' => StatusEnum::class,
            'start_date' => 'date',
            'end_date' => 'date',
        ];
    }

    /**
     * @return array<int, string|AllowedFilter>
     */
    public static function getFilters(): array
    {
        return [
            AllowedFilter::exact('id'),
            AllowedFilter::partial('tournament_name'),
            AllowedFilter::scope('search'),
            'status',
            'tournament_type',
            'city',
            AllowedFilter::callback('schedule_window', function (Builder $query, mixed $value): void {
                if (! is_string($value) || $value === '') {
                    return;
                }
                $phase = TournamentScheduleWindowEnum::tryFrom($value);
                if ($phase === null) {
                    return;
                }
                self::applyScheduleWindowFilter($query, $phase);
            }),
        ];
    }

    /**
     * Free-search scope: tournament name, venue, city, OR the organizer/creator's
     * name/nickname/email/phone (delegates to {@see User::scopeSearch()},
     * both relations already eager-loaded via `->with(['organizer', 'creator'])`).
     */
    public function scopeSearch(Builder $query, ?string $value): void
    {
        if ($value === null || $value === '') {
            return;
        }
        $term = '%'.addcslashes(mb_strtolower($value), '%_\\').'%';
        $userIds = User::query()->select('id')->search($value)->pluck('id');

        $query->where(function (Builder $q) use ($term, $userIds): void {
            $q->whereRaw('LOWER(tournament_name) LIKE ?', [$term])
                ->orWhereRaw("LOWER(COALESCE(venue_name, '')) LIKE ?", [$term])
                ->orWhereRaw("LOWER(COALESCE(city, '')) LIKE ?", [$term]);
            if ($userIds->isNotEmpty()) {
                $q->orWhereIn('organizer_id', $userIds)
                    ->orWhereIn('created_by', $userIds);
            }
        });
    }

    /**
     * Filter rows by calendar phase (start/end vs today). Uses date-only comparison in the app timezone.
     */
    public static function applyScheduleWindowFilter(Builder $query, TournamentScheduleWindowEnum $phase): void
    {
        $today = now()->toDateString();

        match ($phase) {
            TournamentScheduleWindowEnum::UPCOMING => $query
                ->whereNotNull('start_date')
                ->whereDate('start_date', '>', $today),
            TournamentScheduleWindowEnum::LIVE => $query
                ->whereNotNull('start_date')
                ->whereDate('start_date', '<=', $today)
                ->where(function (Builder $q) use ($today): void {
                    $q->whereNull('end_date')
                        ->orWhereDate('end_date', '>=', $today);
                }),
            TournamentScheduleWindowEnum::COMPLETED => $query
                ->whereNotNull('end_date')
                ->whereDate('end_date', '<', $today),
        };
    }

    /**
     * Derived calendar phase for UI (null when {@see $start_date} is missing).
     */
    public function schedulePhase(): ?TournamentScheduleWindowEnum
    {
        if ($this->start_date === null) {
            return null;
        }

        $today = now()->startOfDay();
        $start = $this->start_date->copy()->startOfDay();

        if ($start->isAfter($today)) {
            return TournamentScheduleWindowEnum::UPCOMING;
        }

        if ($this->end_date === null) {
            return TournamentScheduleWindowEnum::LIVE;
        }

        $end = $this->end_date->copy()->startOfDay();

        if ($end->lt($today)) {
            return TournamentScheduleWindowEnum::COMPLETED;
        }

        return TournamentScheduleWindowEnum::LIVE;
    }

    /**
     * @return array<int, string>
     */
    public static function getSorts(): array
    {
        return ['id', 'tournament_name', 'start_date', 'status', 'created_at', 'updated_at'];
    }

    /**
     * User (organizer) who manages this tournament.
     */
    public function organizer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'organizer_id');
    }

    /**
     * Backoffice (or API) user who created this tournament row (audit / scope).
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Broadcast / Match-Ops staff for this tournament (pivot).
     * At most one user per tournament (unique tournament_id on pivot).
     */
    public function broadcasters(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'tournament_broadcaster')
            ->withTimestamps();
    }

    /**
     * Teams participating in this tournament.
     * When number_of_groups > 1, each team has pivot group_index (1..number_of_groups).
     */
    public function teams(): BelongsToMany
    {
        return $this->belongsToMany(Team::class, 'tournament_team')
            ->orderBy('teams.name')
            ->orderBy('teams.code')
            ->withPivot('group_index', 'has_own_squad')
            ->withTimestamps();
    }

    /**
     * Most teams one group can hold: the team cap split evenly across groups (rounded up).
     * Null when the tournament has no groups or no team cap.
     */
    public function groupCapacity(): ?int
    {
        $groups = (int) $this->number_of_groups;
        if ($groups <= 1 || $this->number_of_teams === null) {
            return null;
        }

        return (int) ceil((int) $this->number_of_teams / $groups);
    }

    /** Teams currently in the given group. */
    public function teamsInGroupCount(int $groupIndex): int
    {
        return $this->teams()->wherePivot('group_index', $groupIndex)->count();
    }

    /**
     * App users on team rosters for teams participating in this tournament (via team_user + tournament_team).
     * A user on multiple teams appears once per team in the relation collection; use distinct() when needed.
     */
    public function squadPlayers(): BelongsToMany
    {
        $instance = $this->newRelatedInstance(User::class);

        return (new TournamentSquadPlayersRelation(
            $instance->newQuery(),
            $this,
            'team_user',
            'team_id',
            'user_id',
            $this->getKeyName(),
            $instance->getKeyName(),
            __FUNCTION__,
        ))
            ->orderBy('users.name')
            ->orderBy('users.nickname');
    }

    /**
     * Matches (fixtures) for this tournament.
     */
    public function matches(): HasMany
    {
        return $this->hasMany(TournamentMatch::class, 'tournament_id')
            ->orderBy('match_date')
            ->orderByRaw("COALESCE(match_time, '00:00:00')");
    }

    /**
     * User reactions (like/dislike) for this tournament.
     */
    public function userReactions(): HasMany
    {
        return $this->hasMany(TournamentUserReaction::class, 'tournament_id');
    }

    public function interestCampaigns(): HasMany
    {
        return $this->hasMany(TournamentInterestCampaign::class, 'tournament_id');
    }

    /**
     * Public URL for the tournament logo / display image (null when unset).
     */
    public function logoUrl(): ?string
    {
        return MediaDisk::url($this->display_image);
    }

    /**
     * Eager-load `squad_player_count`: distinct players across this tournament's effective squads —
     * the tournament-only squad where a team has one (`has_own_squad`), else its club roster.
     */
    public function scopeWithSquadPlayerCount(Builder $query): void
    {
        if ($query->getQuery()->columns === null) {
            $query->select($query->qualifyColumn('*'));
        }

        $tournaments = $query->getModel()->getTable();

        $query->selectSub(
            DB::table('users')
                ->selectRaw('count(distinct users.id)')
                ->where(function ($q) use ($tournaments): void {
                    $q->whereExists(fn ($club) => $club->from('tournament_team')
                        ->join('team_user', 'team_user.team_id', '=', 'tournament_team.team_id')
                        ->whereColumn('tournament_team.tournament_id', $tournaments.'.id')
                        ->where('tournament_team.has_own_squad', false)
                        ->whereColumn('team_user.user_id', 'users.id'))
                        ->orWhereExists(fn ($own) => $own->from('tournament_team_players')
                            ->join('tournament_team', function ($j): void {
                                $j->on('tournament_team.tournament_id', '=', 'tournament_team_players.tournament_id')
                                    ->on('tournament_team.team_id', '=', 'tournament_team_players.team_id');
                            })
                            ->whereColumn('tournament_team_players.tournament_id', $tournaments.'.id')
                            ->where('tournament_team.has_own_squad', true)
                            ->whereColumn('tournament_team_players.user_id', 'users.id'));
                }),
            'squad_player_count',
        );
    }
}
