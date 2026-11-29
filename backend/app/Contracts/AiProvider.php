<?php

namespace App\Contracts;

interface AiProvider
{
    /**
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>
     */
    public function extractIntent(string $message, array $context = []): array;
}
