<?php

namespace App\Services\Award;

use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * A Fan Awards rule blocked the action (status transition or edit rule). Rendered as 422.
 */
class AwardRuleException extends HttpException
{
    public function __construct(string $message)
    {
        parent::__construct(422, $message);
    }
}
