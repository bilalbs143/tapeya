<?php

namespace App\Services\Award;

use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardVote;
use Illuminate\Support\Collection;

/**
 * Live tallies (ops only) and the frozen results written at announce.
 */
final class AwardTallyService
{
    /**
     * SUM(weight) and COUNT(*) per nominee for one category.
     *
     * @return array<int, array{votes: int, voters: int}>
     */
    public function totals(AwardCategory $category): array
    {
        return AwardVote::query()
            ->where('category_id', $category->id)
            ->groupBy('nominee_id')
            ->selectRaw('nominee_id, COALESCE(SUM(weight), 0) AS votes, COUNT(*) AS voters')
            ->get()
            ->mapWithKeys(fn ($row) => [(int) $row->nominee_id => [
                'votes' => (int) $row->votes,
                'voters' => (int) $row->voters,
            ]])
            ->all();
    }

    /**
     * Ranked live rows for one category. Opted-out nominees keep their count but get no rank.
     * Dense rank: equal counts share a rank.
     *
     * @return list<array{nominee: AwardNominee, votes: int, voters: int, rank: ?int, opted_out: bool}>
     */
    public function rankedRows(AwardCategory $category): array
    {
        $totals = $category->isFanVote() ? $this->totals($category) : [];
        /** @var Collection<int, AwardNominee> $nominees */
        $nominees = $category->relationLoaded('nominees') ? $category->nominees : $category->nominees()->with('user')->get();

        $rows = $nominees->map(fn (AwardNominee $n) => [
            'nominee' => $n,
            'votes' => $totals[$n->id]['votes'] ?? 0,
            'voters' => $totals[$n->id]['voters'] ?? 0,
            'rank' => null,
            'opted_out' => $n->isOptedOut(),
        ])->sortBy([
            ['votes', 'desc'],
            fn ($a, $b) => $a['nominee']->sort_order <=> $b['nominee']->sort_order,
        ])->values()->all();

        if (! $category->isFanVote()) {
            return $rows;
        }

        $rank = 0;
        $previous = null;
        foreach ($rows as $i => $row) {
            if ($row['opted_out']) {
                continue;
            }
            if ($previous !== $row['votes']) {
                $rank++;
                $previous = $row['votes'];
            }
            $rows[$i]['rank'] = $rank;
        }

        return $rows;
    }

    /**
     * Nominee ids the system suggests as winners: every active rank-1 nominee with at least one vote.
     *
     * @param  list<array{nominee: AwardNominee, votes: int, rank: ?int, opted_out: bool}>  $rows
     * @return list<int>
     */
    public function suggestedWinnerIds(array $rows): array
    {
        return array_values(array_map(
            fn ($row) => $row['nominee']->id,
            array_filter($rows, fn ($row) => $row['rank'] === 1 && $row['votes'] > 0),
        ));
    }

    /**
     * Ops view for the Results tab.
     *
     * @return list<array<string, mixed>>
     */
    public function liveReport(AwardShow $show): array
    {
        $show->loadMissing(['categories.nominees.user']);

        return $show->categories->map(function (AwardCategory $category) {
            $rows = $this->rankedRows($category);
            $suggested = $category->isFanVote() ? $this->suggestedWinnerIds($rows) : [];

            return [
                'category_id' => $category->id,
                'title' => $category->title,
                'decision_mode' => $category->decision_mode->value,
                'total_votes' => array_sum(array_column($rows, 'votes')),
                'is_tie' => count($suggested) > 1,
                'suggested_winner_ids' => $suggested,
                'warnings' => array_values(array_map(
                    fn ($row) => sprintf('%s opted out with %d vote(s); not eligible to win.', $row['nominee']->resolvedDisplayName(), $row['votes']),
                    array_filter($rows, fn ($row) => $row['opted_out'] && $row['votes'] > 0),
                )),
                'nominees' => array_map(fn ($row) => [
                    'nominee_id' => $row['nominee']->id,
                    'user_id' => $row['nominee']->user_id,
                    'display_name' => $row['nominee']->resolvedDisplayName(),
                    'avatar_url' => $row['nominee']->resolvedAvatarUrl(),
                    'votes' => $row['votes'],
                    'voters' => $row['voters'],
                    'rank' => $row['rank'],
                    'opted_out' => $row['opted_out'],
                    'is_winner' => (bool) $row['nominee']->is_winner,
                ], $rows),
            ];
        })->values()->all();
    }

    /**
     * Freeze results onto nominees. $winners maps category id → nominee ids picked by ops;
     * categories missing from the map fall back to the suggestion (fan_vote only).
     *
     * @param  array<int|string, list<int>>  $winners
     */
    public function freeze(AwardShow $show, array $winners): void
    {
        $show->load(['categories.nominees.user']);

        foreach ($show->categories as $category) {
            $rows = $this->rankedRows($category);
            $eligibleIds = array_values(array_map(
                fn ($row) => $row['nominee']->id,
                array_filter($rows, fn ($row) => ! $row['opted_out']),
            ));

            $picked = array_values(array_unique(array_map('intval', $winners[$category->id] ?? [])));

            if ($picked === []) {
                if (! $category->isFanVote()) {
                    throw new AwardRuleException("Pick a winner for Panel Pick category \"{$category->title}\".");
                }
                $picked = $this->suggestedWinnerIds($rows);
                if ($picked === []) {
                    throw new AwardRuleException("\"{$category->title}\" has no votes. Pick a winner.");
                }
            }

            $invalid = array_diff($picked, $eligibleIds);
            if ($invalid !== []) {
                throw new AwardRuleException("Winners for \"{$category->title}\" must be active nominees of that category.");
            }

            foreach ($rows as $row) {
                /** @var AwardNominee $nominee */
                $nominee = $row['nominee'];
                $nominee->vote_count = $category->isFanVote() ? $row['votes'] : null;
                $nominee->rank = $row['rank'];
                $nominee->is_winner = in_array($nominee->id, $picked, true);
                if (! $category->isFanVote() && $nominee->is_winner) {
                    $nominee->rank = 1;
                }
                $nominee->save();
            }
        }
    }
}
