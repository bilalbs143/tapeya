<?php

namespace App\Services\Award;

use App\Models\AwardVote;
use RuntimeException;

/**
 * Vote refused. $type is an ApiErrorCatalog type (AWARD_VOTE_*); $reason is a stable
 * machine code the app can branch on.
 */
class AwardVoteRejected extends RuntimeException
{
    public function __construct(
        public readonly string $type,
        public readonly string $reason,
        string $message,
        public readonly ?AwardVote $existingVote = null,
    ) {
        parent::__construct($message);
    }
}
