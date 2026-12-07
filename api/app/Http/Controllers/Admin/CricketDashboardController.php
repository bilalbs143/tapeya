<?php

namespace App\Http\Controllers\Admin;

use App\Enums\Event\MatchKindEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * Single-endpoint cricket dashboard stats.
 *
 * Aggregates all data for the admin cricket dashboard in one HTTP round-trip.
 * Fixture aggregates are tournament-kind only; quick matches are reported separately.
 * Heavy queries use DB:: directly to avoid Eloquent overhead on large datasets.
 */
class CricketDashboardController extends Controller
{
    use BaseControllerTrait;

    public function __invoke(): JsonResponse
    {
        return $this->success($this->buildDashboardPayload());
    }

    /**
     * @return array<string, mixed>
     */
    private function buildDashboardPayload(): array
    {
        $today = now()->toDateString();
        $now = Carbon::now();
        $thirtyAgo = $now->copy()->subDays(29)->startOfDay();
        $sixMonths = $now->copy()->subMonths(5)->startOfMonth();

        // ── KPI Counts ────────────────────────────────────────────────────────
        $tournamentsTotal = Tournament::query()->count();

        // "Active" = live window (started and not yet ended)
        $tournamentsActive = Tournament::query()
            ->whereNotNull('start_date')
            ->whereDate('start_date', '<=', $today)
            ->where(function ($q) use ($today) {
                $q->whereNull('end_date')->orWhereDate('end_date', '>=', $today);
            })
            ->count();

        $matchesTotal = $this->tournamentMatches()->count();
        $matchesCompleted = $this->tournamentMatches()->where('status', MatchStatusEnum::COMPLETED->value)->count();
        $teamsTotal = Team::query()->count();

        // ── Tournament Phase Breakdown ────────────────────────────────────────
        $phaseUpcoming = Tournament::query()
            ->whereNotNull('start_date')
            ->whereDate('start_date', '>', $today)
            ->count();
        $phaseLive = $tournamentsActive;
        $phaseCompleted = Tournament::query()
            ->whereNotNull('end_date')
            ->whereDate('end_date', '<', $today)
            ->count();

        // ── Match Status Breakdown ────────────────────────────────────────────
        $matchStatusCounts = $this->tournamentMatches()
            ->selectRaw('status, COUNT(*) as cnt')
            ->groupBy('status')
            ->pluck('cnt', 'status')
            ->all();

        $matchStatus = [
            'scheduled' => (int) ($matchStatusCounts['scheduled'] ?? 0),
            'toss_done' => (int) ($matchStatusCounts['toss_done'] ?? 0),
            'in_progress' => (int) ($matchStatusCounts['in_progress'] ?? 0),
            'completed' => (int) ($matchStatusCounts['completed'] ?? 0),
            'cancelled' => (int) ($matchStatusCounts['cancelled'] ?? 0),
        ];

        // ── Tournaments by Type ─────────────────────────────────────────────
        $tournamentsByType = Tournament::query()
            ->selectRaw('tournament_type, COUNT(*) as cnt')
            ->groupBy('tournament_type')
            ->orderByDesc('cnt')
            ->get()
            ->map(fn ($r) => [
                'type' => $r->tournament_type,
                'label' => $this->tournamentTypeLabel($r->tournament_type),
                'count' => (int) $r->cnt,
            ])
            ->values()
            ->all();

        // ── Top Teams by Wins ─────────────────────────────────────────────────
        $topTeams = DB::table('matches')
            ->join('teams', 'matches.winning_team_id', '=', 'teams.id')
            ->whereNotNull('matches.winning_team_id')
            ->where('matches.kind', MatchKindEnum::TOURNAMENT->value)
            ->where('matches.status', MatchStatusEnum::COMPLETED->value)
            ->selectRaw('teams.id, teams.name, teams.logo, COUNT(*) as wins')
            ->groupBy('teams.id', 'teams.name', 'teams.logo')
            ->orderByDesc('wins')
            ->limit(8)
            ->get()
            ->map(fn ($r) => [
                'team_id' => $r->id,
                'name' => $r->name,
                'logo' => $r->logo,
                'wins' => (int) $r->wins,
            ])
            ->values()
            ->all();

        // ── Match Activity — last 30 days (daily counts) ──────────────────────
        $matchActivity = DB::table('matches')
            ->where('kind', MatchKindEnum::TOURNAMENT->value)
            ->where('created_at', '>=', $thirtyAgo)
            ->selectRaw('DATE(created_at) as date, COUNT(*) as cnt')
            ->groupBy('date')
            ->orderBy('date')
            ->get()
            ->keyBy('date');

        $matchDates = [];
        $matchCounts = [];
        for ($i = 29; $i >= 0; $i--) {
            $d = $now->copy()->subDays($i)->format('Y-m-d');
            $matchDates[] = $d;
            $matchCounts[] = (int) ($matchActivity->get($d)?->cnt ?? 0);
        }

        // ── Tournaments Created — last 6 months (monthly) ────────────────────
        $tournamentsCreatedRaw = DB::table('tournaments')
            ->where('created_at', '>=', $sixMonths)
            ->selectRaw("TO_CHAR(created_at, 'YYYY-MM') as month, COUNT(*) as cnt")
            ->groupBy('month')
            ->orderBy('month')
            ->get()
            ->keyBy('month');

        $tournamentsMonthlyCounts = [];
        $tournamentsMonthlyLabels = [];
        for ($i = 5; $i >= 0; $i--) {
            $key = $now->copy()->subMonths($i)->format('Y-m');
            $label = $now->copy()->subMonths($i)->format('M');
            $tournamentsMonthlyLabels[] = $label;
            $tournamentsMonthlyCounts[] = (int) ($tournamentsCreatedRaw->get($key)?->cnt ?? 0);
        }

        // ── Quick Matches (kind = quick) ──────────────────────────────────────
        $quickMatchesTotal = $this->quickMatches()->count();
        $quickMatchesLive = $this->quickMatches()
            ->where('status', MatchStatusEnum::IN_PROGRESS->value)
            ->count();
        // Proxy for "completed recently": there is no dedicated completion timestamp,
        // so any later edit to a completed quick match can pull it back into this window.
        $quickMatchesCompleted7d = $this->quickMatches()
            ->where('status', MatchStatusEnum::COMPLETED->value)
            ->where('updated_at', '>=', $now->copy()->subDays(7))
            ->count();

        $quickActivity = DB::table('matches')
            ->where('kind', MatchKindEnum::QUICK->value)
            ->where('created_at', '>=', $thirtyAgo)
            ->selectRaw('DATE(created_at) as date, COUNT(*) as cnt')
            ->groupBy('date')
            ->orderBy('date')
            ->get()
            ->keyBy('date');

        $quickDates = [];
        $quickCounts = [];
        for ($i = 29; $i >= 0; $i--) {
            $d = $now->copy()->subDays($i)->format('Y-m-d');
            $quickDates[] = $d;
            $quickCounts[] = (int) ($quickActivity->get($d)?->cnt ?? 0);
        }

        $recentQuickMatches = $this->quickMatches()
            ->with([
                'homeTeam:id,name',
                'awayTeam:id,name',
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(8)
            ->get()
            ->map(fn ($m) => [
                'id' => $m->id,
                'home_team' => $m->homeTeam?->name,
                'away_team' => $m->awayTeam?->name,
                'status' => $m->status instanceof \BackedEnum ? $m->status->value : $m->status,
                'match_date' => $m->match_date?->toDateString(),
            ])
            ->values()
            ->all();

        // ── Live Matches ──────────────────────────────────────────────────────
        $liveMatches = $this->tournamentMatches()
            ->where('status', MatchStatusEnum::IN_PROGRESS->value)
            ->with([
                'tournament:id,tournament_name',
                'homeTeam:id,name,logo',
                'awayTeam:id,name,logo',
            ])
            ->orderByDesc('updated_at')
            ->limit(6)
            ->get()
            ->map(fn ($m) => [
                'id' => $m->id,
                'tournament_name' => $m->tournament?->tournament_name,
                'home_team' => $m->homeTeam?->name,
                'away_team' => $m->awayTeam?->name,
                'home_logo' => $m->homeTeam?->logo,
                'away_logo' => $m->awayTeam?->logo,
                'match_date' => $m->match_date?->toDateString(),
                'overs' => $m->overs,
            ])
            ->values()
            ->all();

        // ── Recent Completed Matches ──────────────────────────────────────────
        $recentMatches = $this->tournamentMatches()
            ->where('status', MatchStatusEnum::COMPLETED->value)
            ->with([
                'tournament:id,tournament_name',
                'homeTeam:id,name,logo',
                'awayTeam:id,name,logo',
                'winningTeam:id,name',
            ])
            ->orderByDesc('updated_at')
            ->limit(8)
            ->get()
            ->map(fn ($m) => [
                'id' => $m->id,
                'tournament_name' => $m->tournament?->tournament_name,
                'home_team' => $m->homeTeam?->name,
                'away_team' => $m->awayTeam?->name,
                'winner' => $m->winningTeam?->name,
                'win_by_runs' => $m->win_by_runs,
                'win_by_wickets' => $m->win_by_wickets,
                'is_no_result' => (bool) $m->is_no_result,
                'match_date' => $m->match_date?->toDateString(),
                'overs' => $m->overs,
            ])
            ->values()
            ->all();

        // ── Recent Tournaments ────────────────────────────────────────────────
        $recentTournaments = Tournament::query()
            ->with(['organizer:id,name,nickname'])
            ->orderByDesc('created_at')
            ->limit(8)
            ->get()
            ->map(fn ($t) => [
                'id' => $t->id,
                'tournament_name' => $t->tournament_name,
                'type_label' => $this->tournamentTypeLabel($t->tournament_type),
                'organizer_name' => $t->organizer?->nickname ?? $t->organizer?->name,
                'status' => $t->status?->value,
                'status_label' => $t->status?->label(),
                'created_at' => $t->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        return [
            // KPIs
            'tournaments_total' => $tournamentsTotal,
            'tournaments_active' => $tournamentsActive,
            'matches_total' => $matchesTotal,
            'matches_completed' => $matchesCompleted,
            'teams_total' => $teamsTotal,

            // Phase breakdown
            'phase_counts' => [
                'upcoming' => $phaseUpcoming,
                'live' => $phaseLive,
                'completed' => $phaseCompleted,
            ],

            // Match status breakdown
            'match_status_counts' => $matchStatus,

            // Type breakdown
            'tournaments_by_type' => $tournamentsByType,

            // Top teams
            'top_teams_by_wins' => $topTeams,

            // Match activity (last 30d)
            'match_activity_dates' => $matchDates,
            'match_activity_counts' => $matchCounts,

            // Tournaments created trend (last 6 months)
            'tournaments_monthly_labels' => $tournamentsMonthlyLabels,
            'tournaments_monthly_counts' => $tournamentsMonthlyCounts,

            // Quick matches (kind = quick)
            'quick_matches_total' => $quickMatchesTotal,
            'quick_matches_live' => $quickMatchesLive,
            'quick_matches_completed_7d' => $quickMatchesCompleted7d,
            'quick_matches_activity_dates' => $quickDates,
            'quick_matches_activity_counts' => $quickCounts,
            'recent_quick_matches' => $recentQuickMatches,

            // Live matches
            'live_matches' => $liveMatches,

            // Recent completed matches
            'recent_matches' => $recentMatches,

            // Recent tournaments
            'recent_tournaments' => $recentTournaments,
        ];
    }

    /**
     * @return Builder<TournamentMatch>
     */
    private function tournamentMatches(): Builder
    {
        return TournamentMatch::query()->where('kind', MatchKindEnum::TOURNAMENT);
    }

    /**
     * @return Builder<TournamentMatch>
     */
    private function quickMatches(): Builder
    {
        return TournamentMatch::query()->where('kind', MatchKindEnum::QUICK);
    }

    private function tournamentTypeLabel(mixed $value): string
    {
        if ($value instanceof \BackedEnum) {
            return method_exists($value, 'label') ? $value->label() : ucwords(str_replace('_', ' ', $value->value));
        }

        return ucwords(str_replace('_', ' ', (string) $value));
    }
}
