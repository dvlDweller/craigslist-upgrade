<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\AssistantChatRequest;
use App\Http\Resources\ListingResource;
use App\Services\AssistantService;
use Illuminate\Http\JsonResponse;

class AssistantController extends Controller
{
    public function chat(AssistantChatRequest $request, AssistantService $assistant): JsonResponse
    {
        if (! (bool) config('assistant.enabled', true)) {
            return response()->json([
                'data' => [
                    'reply' => 'The marketplace assistant is currently unavailable.',
                    'listings' => [],
                    'sold_listings' => [],
                    'applied_filters' => [
                        'q' => null,
                        'category' => null,
                        'municipality' => null,
                        'barangay' => null,
                        'min_price' => null,
                        'max_price' => null,
                        'price_type' => null,
                        'sort' => 'newest',
                    ],
                    'clarification' => [
                        'required' => false,
                        'missing' => [],
                    ],
                    'conversation_context' => null,
                    'fallback' => true,
                    'meta' => [
                        'total' => 0,
                        'per_page' => 8,
                        'current_page' => 1,
                    ],
                ],
            ], 503);
        }

        $result = $assistant->chat(
            $request->validated('message'),
            $request->validated('context') ?? []
        );

        return response()->json([
            'data' => [
                'reply' => $result['reply'],
                'listings' => ListingResource::collection($result['listings'])->toArray($request),
                'sold_listings' => ListingResource::collection($result['sold_listings'])->toArray($request),
                'applied_filters' => $result['applied_filters'],
                'clarification' => $result['clarification'],
                'conversation_context' => $result['conversation_context'],
                'fallback' => $result['fallback'],
                'meta' => $result['meta'],
            ],
        ]);
    }
}
