<?php

return [
    'enabled' => filter_var(env('ASSISTANT_ENABLED', true), FILTER_VALIDATE_BOOLEAN),

    'provider' => env('ASSISTANT_PROVIDER', 'openai-compatible'),

    'base_url' => env('ASSISTANT_AI_BASE_URL', 'https://api.openai.com/v1'),
    'api_key' => env('ASSISTANT_AI_API_KEY'),
    'model' => env('ASSISTANT_AI_MODEL', 'gpt-4o-mini'),
    'timeout' => (int) env('ASSISTANT_AI_TIMEOUT', 8),

    'rate_limit' => (int) env('ASSISTANT_RATE_LIMIT', 10),

    'max_message_length' => 500,
    'max_results' => 12,

    'sold_recommendation_limit' => (int) env('ASSISTANT_SOLD_RECOMMENDATION_LIMIT', 3),
];
