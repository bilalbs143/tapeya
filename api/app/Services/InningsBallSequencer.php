<?php

namespace App\Services;

use App\Models\Ball;
use App\Models\Innings;
use Illuminate\Support\Facades\DB;

/**
 * Renumbers an innings after a ball is corrected or deleted.
 *
 * Over, ball_in_over and is_free_hit all depend on the balls before them, so changing one
 * delivery can leave gaps, clashes with the next ball, or a stale free hit further on.
 * Batters and bowlers on later balls stay as scored: a correction changes the runs, not who played.
 * Callers hold {@see Innings::lockForScoring()}.
 */
class InningsBallSequencer
{
    public function resequence(Innings $innings): void
    {
        $changes = [];
        $legalBalls = 0;
        $ballsInOver = [];
        $isFreeHit = false;

        foreach ($innings->balls()->get() as $ball) {
            /** @var Ball $ball */
            $over = intdiv($legalBalls, 6);
            $ballsInOver[$over] = ($ballsInOver[$over] ?? 0) + 1;

            $place = [
                'over' => $over,
                'ball_in_over' => $ballsInOver[$over],
                'is_free_hit' => $isFreeHit,
            ];
            if ($ball->fill($place)->isDirty()) {
                $changes[$ball->id] = $place;
            }

            if ($ball->isLegalDelivery()) {
                $legalBalls++;
            }
            $isFreeHit = InningsStatsService::freeHitAfter($ball, $isFreeHit);
        }

        if ($changes === []) {
            return;
        }

        DB::transaction(function () use ($changes) {
            // Park moved balls on an unused over first: (innings_id, over, ball_in_over) is unique.
            $slot = 0;
            foreach (array_keys($changes) as $id) {
                Ball::query()->whereKey($id)->update(['over' => -1, 'ball_in_over' => ++$slot]);
            }
            foreach ($changes as $id => $place) {
                Ball::query()->whereKey($id)->update($place);
            }
        });
    }
}
