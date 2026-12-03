<?php

namespace App\Exceptions\Scoring;

use RuntimeException;

/**
 * The match moved on under the caller (another scorer, a stale screen): the request is
 * valid but no longer fits the match's state. Controllers answer 409 so the client refreshes.
 */
final class ScoringConflictException extends RuntimeException {}
