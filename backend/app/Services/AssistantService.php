<?php

namespace App\Services;

use App\Contracts\AiProvider;
use App\Models\Category;
use App\Models\Listing;
use Illuminate\Support\Facades\Log;

class AssistantService
{
    public function __construct(
        private readonly ListingSearchService $searchService,
        private readonly AiProvider $provider,
    ) {}

    /**
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>
     */
    public function chat(string $message, array $context = []): array
    {
        $message = trim(preg_replace('/\s+/', ' ', $message) ?? '');

        if ($message === '') {
            return $this->clarifyResponse(
                'Please tell me what you are looking for.',
                [],
                [],
            );
        }

        if ($this->isGreeting($message)) {
            return $this->greetingResponse();
        }

        $approvedCategories = Category::query()
            ->where('is_active', true)
            ->pluck('slug')
            ->values()
            ->all();

        $locations = config('marketplace_locations.municipalities', []);
        $approvedMunicipalities = array_keys($locations);

        $approvedBarangays = [];
        foreach ($locations as $municipality => $data) {
            foreach ($data['barangays'] ?? [] as $barangay) {
                $approvedBarangays[$barangay][] = $municipality;
            }
        }

        $validatedContext = $this->validatedContext($context, $approvedCategories, $approvedMunicipalities, $approvedBarangays);
        $pending = $validatedContext['pending'];
        $contextFilters = $validatedContext['filters'];

        $providerContext = [
            'categories' => $approvedCategories,
            'municipalities' => $approvedMunicipalities,
            'barangays' => array_keys($approvedBarangays),
            'context' => $contextFilters,
        ];

        try {
            $rawIntent = $this->provider->extractIntent($message, $providerContext);
        } catch (\Throwable $e) {
            Log::channel('stderr')->error(
                'Assistant provider failed to extract intent.',
                [
                    'exception_class' => $e::class,
                    'exception_code' => (int) $e->getCode(),
                    'message_length' => strlen($message),
                    'has_context' => $context !== [],
                ]
            );

            return $this->fallbackResponse($message);
        }

        $intent = in_array($rawIntent['intent'] ?? null, ['search_listings', 'clarify', 'unsupported'], true)
            ? $rawIntent['intent']
            : 'clarify';

        if ($intent === 'unsupported') {
            return $this->unsupportedResponse();
        }

        $query = $this->stringOrNull($rawIntent['query'] ?? null, 255);
        $categorySlug = $this->approvedValue($rawIntent['category_slug'] ?? null, $approvedCategories);
        $municipality = $this->approvedValue($rawIntent['municipality'] ?? null, $approvedMunicipalities);
        $barangay = $this->approvedBarangay($rawIntent['barangay'] ?? null, $municipality, $approvedBarangays);
        $priceType = $this->approvedValue($rawIntent['price_type'] ?? null, ['fixed', 'free', 'contact']);
        $sort = $this->approvedValue($rawIntent['sort'] ?? null, ['newest', 'price_asc', 'price_desc']) ?? 'newest';
        // The provider's flag is advisory: only explicit user wording may relax the budget gate.
        $anyBudget = $this->hasExplicitAnyBudgetIntent($message);
        $minPrice = $this->numericOrNull($rawIntent['min_price'] ?? null);
        $maxPrice = $this->numericOrNull($rawIntent['max_price'] ?? null);

        if ($anyBudget) {
            $minPrice = null;
            $maxPrice = null;
        }

        if ($priceType === 'free') {
            $minPrice = null;
            $maxPrice = null;
        }

        if ($minPrice !== null && $maxPrice !== null && $maxPrice < $minPrice) {
            $minPrice = null;
            $maxPrice = null;
        }

        $limit = (int) ($rawIntent['limit'] ?? 8);
        $limit = max(1, min(12, $limit));

        $reply = is_string($rawIntent['reply'] ?? null) ? trim($rawIntent['reply']) : '';

        $soldRequested = ($rawIntent['include_sold'] ?? null) === true
            || preg_match('/\bsold|unavailable|no longer available\b/i', $message) === 1;

        $hasNewTopic = $categorySlug !== null
            || $query !== null
            || $municipality !== null
            || $barangay !== null
            || $priceType !== null
            || $sort !== 'newest';

        $answersPendingCategory = in_array('category', $pending, true)
            && ($categorySlug !== null || $query !== null);
        $answersPendingBudget = in_array('budget', $pending, true)
            && ($minPrice !== null || $maxPrice !== null || $anyBudget || $priceType === 'free');
        $answersPendingLocation = in_array('municipality', $pending, true)
            && $municipality !== null;
        $answersPendingBarangay = in_array('barangay', $pending, true)
            && $barangay !== null;

        $isIndependentSearch = $hasNewTopic && ! (
            $answersPendingCategory
            || $answersPendingBudget
            || $answersPendingLocation
            || $answersPendingBarangay
        );

        $mergedCategory = $categorySlug;
        $mergedQuery = $query;
        $mergedMunicipality = $municipality;
        $mergedBarangay = $barangay;
        $mergedPriceType = $priceType;
        $mergedSort = $sort;
        $mergedMinPrice = $minPrice;
        $mergedMaxPrice = $maxPrice;
        $mergedAnyBudget = $anyBudget;

        $mergedIncludeSold = $soldRequested;

        // Deterministic clarification resolution: do not depend exclusively on the AI
        // provider to decide whether a short answer (for example "Any budget") resolves
        // a pending clarification. When every pending field is answered by the current
        // turn, continue the existing search even if the provider labels the reply as
        // "clarify" and returns a misleading clarification message.
        $categoryResolved = $categorySlug !== null || $query !== null;
        $budgetResolved = $minPrice !== null
            || $maxPrice !== null
            || $priceType === 'free'
            || $anyBudget;
        $municipalityResolved = $municipality !== null;
        $barangayResolved = $barangay !== null;

        $allPendingAnswered = ! empty($pending)
            && (! in_array('category', $pending, true) || $categoryResolved)
            && (! in_array('budget', $pending, true) || $budgetResolved)
            && (! in_array('municipality', $pending, true) || $municipalityResolved)
            && (! in_array('barangay', $pending, true) || $barangayResolved);

        if ($intent !== 'search_listings' && $allPendingAnswered) {
            $intent = 'search_listings';
            $reply = '';
        }

        if (! $isIndependentSearch && ! empty($pending)) {
            if ($mergedCategory === null) {
                $mergedCategory = $contextFilters['category'] ?? null;
            }

            if ($mergedQuery === null) {
                $mergedQuery = $contextFilters['q'] ?? null;
            }

            if ($mergedMunicipality === null) {
                $mergedMunicipality = $contextFilters['municipality'] ?? null;
            }

            if ($mergedBarangay === null) {
                $mergedBarangay = $contextFilters['barangay'] ?? null;
            }

            if ($mergedMinPrice === null && $mergedMaxPrice === null && $mergedPriceType === null && ! $mergedAnyBudget) {
                $mergedMinPrice = $contextFilters['min_price'] ?? null;
                $mergedMaxPrice = $contextFilters['max_price'] ?? null;
                $mergedPriceType = $contextFilters['price_type'] ?? null;
                $mergedAnyBudget = ($contextFilters['any_budget'] ?? false) === true;
            }

            if (! $mergedIncludeSold && ($contextFilters['include_sold'] ?? false) === true) {
                $mergedIncludeSold = true;
            }

            if ($mergedSort === 'newest' && isset($contextFilters['sort'])) {
                $mergedSort = $contextFilters['sort'];
            }
        }

        $categorySlug = $mergedCategory;
        $query = $mergedQuery;
        $municipality = $mergedMunicipality;
        $barangay = $mergedBarangay;
        $priceType = $mergedPriceType;
        $sort = $mergedSort;
        $minPrice = $mergedMinPrice;
        $maxPrice = $mergedMaxPrice;
        $anyBudget = $mergedAnyBudget;
        $soldRequested = $mergedIncludeSold;

        $needsCategory = $categorySlug === null
            && $query === null;

        $needsBudget = $minPrice === null
            && $maxPrice === null
            && $priceType === null
            && ! $anyBudget;

        if ($intent !== 'search_listings') {
            $reply = $reply !== '' ? $reply : 'I can help you search marketplace listings. Try mentioning a category, location, or budget.';

            return [
                'reply' => $reply,
                'listings' => collect(),
                'sold_listings' => collect(),
                'applied_filters' => $this->appliedFilters($query, $categorySlug, $municipality, $barangay, $minPrice, $maxPrice, $priceType, $sort),
                'clarification' => [
                    'required' => false,
                    'missing' => [],
                ],
                'conversation_context' => null,
                'fallback' => false,
                'meta' => [
                    'total' => 0,
                    'per_page' => $limit,
                    'current_page' => 1,
                ],
            ];
        }

        if ($needsCategory || $needsBudget) {
            $missing = [];
            if ($needsCategory) {
                $missing[] = 'category';
            }
            if ($needsBudget) {
                $missing[] = 'budget';
            }

            $reply = $this->clarificationReply($missing);

            $partialFilters = $this->appliedFilters($query, $categorySlug, $municipality, $barangay, $minPrice, $maxPrice, $priceType, $sort);
            $contextFilters = $this->contextFilters($query, $categorySlug, $municipality, $barangay, $minPrice, $maxPrice, $priceType, $sort, $anyBudget, $soldRequested);

            return [
                'reply' => $reply,
                'listings' => collect(),
                'sold_listings' => collect(),
                'applied_filters' => $partialFilters,
                'clarification' => [
                    'required' => true,
                    'missing' => $missing,
                ],
                'conversation_context' => [
                    'filters' => $contextFilters,
                    'pending' => $missing,
                ],
                'fallback' => false,
                'meta' => [
                    'total' => 0,
                    'per_page' => $limit,
                    'current_page' => 1,
                ],
            ];
        }

        $filters = [
            'category' => $categorySlug,
            'q' => $query,
            'municipality' => $municipality !== null ? [$municipality] : null,
            'barangay' => $barangay,
            'min_price' => $minPrice,
            'max_price' => $maxPrice,
            'price_type' => $priceType,
            'sort' => $sort,
            'per_page' => $limit,
            'page' => 1,
        ];

        $results = $this->searchService->search($filters);

        if ($reply === '') {
            $count = $results->total();
            $reply = $count === 0
                ? 'I could not find matching active listings. Try broadening your search.'
                : "I found {$count} active listing".($count === 1 ? '' : 's').'.';
        }

        $soldListings = collect();
        $soldRequested = $soldRequested || ($rawIntent['include_sold'] ?? false) === true
            || preg_match('/\bsold|unavailable|no longer available\b/i', $message) === 1;

        if ($results->isEmpty() || $soldRequested) {
            $soldFilters = $filters;
            $soldFilters['per_page'] = min((int) config('assistant.sold_recommendation_limit', 3), $limit);
            $soldFilters['page'] = 1;

            $soldResults = $this->searchService->search($soldFilters, Listing::STATUS_SOLD);
            $soldListings = $soldResults->getCollection();
        }

        return [
            'reply' => $reply,
            'listings' => $results->getCollection(),
            'sold_listings' => $soldListings,
            'applied_filters' => $this->appliedFilters($query, $categorySlug, $municipality, $barangay, $minPrice, $maxPrice, $priceType, $sort),
            'clarification' => [
                'required' => false,
                'missing' => [],
            ],
            'conversation_context' => null,
            'fallback' => false,
            'meta' => [
                'total' => $results->total(),
                'per_page' => $results->perPage(),
                'current_page' => $results->currentPage(),
            ],
        ];
    }

    private function greetingResponse(): array
    {
        return [
            'reply' => "Hi! I'm BiliBuddy. I can help you find marketplace listings. Tell me what you're looking for.",
            'listings' => collect(),
            'sold_listings' => collect(),
            'applied_filters' => $this->appliedFilters(null, null, null, null, null, null, null, 'newest'),
            'clarification' => [
                'required' => false,
                'missing' => [],
            ],
            'conversation_context' => null,
            'fallback' => false,
            'meta' => [
                'total' => 0,
                'per_page' => 8,
                'current_page' => 1,
            ],
        ];
    }

    private function unsupportedResponse(): array
    {
        return [
            'reply' => 'I can only help with marketplace searches. Try asking for a category, location, or budget.',
            'listings' => collect(),
            'sold_listings' => collect(),
            'applied_filters' => $this->appliedFilters(null, null, null, null, null, null, null, 'newest'),
            'clarification' => [
                'required' => false,
                'missing' => [],
            ],
            'conversation_context' => null,
            'fallback' => false,
            'meta' => [
                'total' => 0,
                'per_page' => 8,
                'current_page' => 1,
            ],
        ];
    }

    private function fallbackResponse(string $message): array
    {
        return [
            'reply' => 'I am having trouble searching right now. Please try again or use the marketplace filters.',
            'listings' => collect(),
            'sold_listings' => collect(),
            'applied_filters' => $this->appliedFilters(null, null, null, null, null, null, null, 'newest'),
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
        ];
    }

    private function clarifyResponse(string $reply, array $filters, array $missing): array
    {
        return [
            'reply' => $reply,
            'listings' => collect(),
            'sold_listings' => collect(),
            'applied_filters' => $filters,
            'clarification' => [
                'required' => true,
                'missing' => $missing,
            ],
            'conversation_context' => [
                'filters' => $filters,
                'pending' => $missing,
            ],
            'fallback' => false,
            'meta' => [
                'total' => 0,
                'per_page' => 8,
                'current_page' => 1,
            ],
        ];
    }

    private function isGreeting(string $message): bool
    {
        $normalized = strtolower(trim($message));

        return (bool) preg_match('/^(hi|hello|hey|good (morning|afternoon|evening)|greetings|how are you)[!.,? ]*$/', $normalized);
    }

    private function hasExplicitAnyBudgetIntent(string $message): bool
    {
        $normalized = strtolower(trim($message));

        if ($normalized === '') {
            return false;
        }

        // Detect bounded price expressions first: a comparator or number attached to
        // budget/price wording means a real constraint, never an unrestricted budget.
        $bounded = '/\\b(?:budget|price|amount)\\b\\s*(?:under|over|at\\s+most|at\\s+least|less\\s+than|greater\\s+than|more\\s+than|below|above|between|\\d)|(?:under|over|at\\s+most|at\\s+least|less\\s+than|greater\\s+than|more\\s+than|below|above|between|\\d)\\s*(?:budget|price|amount)\\b/i';

        if (preg_match($bounded, $normalized) === 1) {
            return false;
        }

        $unrestricted = '/\\b(?:'
            .'any\\s+(?:budget|price|amount)(?!\\s*(?:under|over|at\\s+most|at\\s+least|less\\s+than|greater\\s+than|more\\s+than|below|above|between|\\d))'
            .'|no\\s+(?:budget|price)\\s+(?:limit|cap|ceiling|max(?:imum)?)'
            .'|no\\s+(?:maximum|max)\\s+(?:budget|price)'
            .'|no\\s+cap\\s+on\\s+(?:budget|price)'
            .'|without\\s+(?:a\\s+)?(?:budget|price)\\s+(?:limit|cap|ceiling|max(?:imum)?)'
            .'|(?:unlimited|flexible)\\s+budget'
            .'|budget\\s+(?:is\\s+)?flexible'
            .'|budget\\s+(?:does\\s+not|doesn.t|is\\s+not|isn.t)\\s+(?:matter|important|a\\s+concern|an\\s+issue)'
            .'|price\\s+(?:does\\s+not|doesn.t|is\\s+not|isn.t)\\s+(?:matter|important|a\\s+concern|an\\s+issue)'
            .'|whatever\\s+(?:the\\s+)?(?:budget|price)'
            .')\\b/i';

        if (preg_match($unrestricted, $normalized) !== 1) {
            return false;
        }

        // \"I have no budget\" / \"I don't have any budget\" describes scarcity, not an unrestricted budget.
        $scarcity = '/\\b(?:i|we)\\s+(?:have|has|got|do\\s+not\\s+have|don.t\\s+have|did\\s+not\\s+have|didn.t\\s+have)\\s+(?:no|any|a|much)?\\s*budget\\b(?!\\s*(?:limit|cap|ceiling|max(?:imum)?))/i';

        return preg_match($scarcity, $normalized) !== 1;
    }

    private function clarificationReply(array $missing): string
    {
        $categoryQuestion = 'What kind of item are you looking for? You can name a category or describe it.';
        $budgetQuestion = "What's your budget in Philippine pesos? You can also say any budget.";

        if (in_array('category', $missing, true) && in_array('budget', $missing, true)) {
            return 'What kind of item are you looking for, and what\'s your budget in Philippine pesos? You can also say any budget.';
        }

        if (in_array('category', $missing, true)) {
            return $categoryQuestion;
        }

        return $budgetQuestion;
    }

    private function validatedContext(array $context, array $approvedCategories, array $approvedMunicipalities, array $approvedBarangays): array
    {
        $filters = isset($context['filters']) && is_array($context['filters'])
            ? $context['filters']
            : $context;

        $validated = [];

        if (isset($filters['category']) && is_string($filters['category']) && in_array($filters['category'], $approvedCategories, true)) {
            $validated['category'] = $filters['category'];
        }

        if (isset($filters['q']) && is_string($filters['q'])) {
            $validated['q'] = trim(mb_substr($filters['q'], 0, 255));
        }

        if (isset($filters['municipality']) && is_string($filters['municipality']) && in_array($filters['municipality'], $approvedMunicipalities, true)) {
            $validated['municipality'] = $filters['municipality'];
        }

        if (isset($filters['barangay']) && is_string($filters['barangay']) && isset($approvedBarangays[$filters['barangay']])) {
            $municipality = $validated['municipality'] ?? null;
            $allowed = $approvedBarangays[$filters['barangay']];

            if ($municipality === null || in_array($municipality, $allowed, true)) {
                $validated['barangay'] = $filters['barangay'];
            }
        }

        if (isset($filters['min_price'])) {
            $value = $this->numericOrNull($filters['min_price']);
            if ($value !== null) {
                $validated['min_price'] = $value;
            }
        }

        if (isset($filters['max_price'])) {
            $value = $this->numericOrNull($filters['max_price']);
            if ($value !== null) {
                $validated['max_price'] = $value;
            }
        }

        if (isset($filters['price_type']) && is_string($filters['price_type']) && in_array($filters['price_type'], ['fixed', 'free', 'contact'], true)) {
            $validated['price_type'] = $filters['price_type'];
        }

        if (isset($filters['sort']) && is_string($filters['sort']) && in_array($filters['sort'], ['newest', 'price_asc', 'price_desc'], true)) {
            $validated['sort'] = $filters['sort'];
        }

        if (isset($filters['any_budget'])) {
            $validated['any_budget'] = $filters['any_budget'] === true;
        }

        if (isset($filters['include_sold'])) {
            $validated['include_sold'] = $filters['include_sold'] === true;
        }

        $pending = [];
        foreach ($context['pending'] ?? [] as $field) {
            if (! is_string($field) || ! in_array($field, ['category', 'budget', 'municipality', 'barangay'], true)) {
                continue;
            }

            if ($field === 'category' && ! isset($validated['category']) && ! isset($validated['q'])) {
                $pending[] = $field;
            }

            if ($field === 'budget' && ! isset($validated['min_price']) && ! isset($validated['max_price']) && ($validated['price_type'] ?? null) !== 'free' && ! ($validated['any_budget'] ?? false)) {
                $pending[] = $field;
            }

            if ($field === 'municipality' && ! isset($validated['municipality'])) {
                $pending[] = $field;
            }

            if ($field === 'barangay' && ! isset($validated['barangay'])) {
                $pending[] = $field;
            }
        }

        if ($pending === []) {
            return ['filters' => [], 'pending' => []];
        }

        return ['filters' => $validated, 'pending' => array_values(array_unique($pending))];
    }

    private function approvedValue(mixed $value, array $approved): ?string
    {
        return is_string($value) && in_array($value, $approved, true) ? $value : null;
    }

    private function approvedBarangay(mixed $value, ?string $municipality, array $approvedBarangays): ?string
    {
        if (! is_string($value) || ! isset($approvedBarangays[$value])) {
            return null;
        }

        $municipalities = $approvedBarangays[$value];

        if ($municipality !== null) {
            return in_array($municipality, $municipalities, true) ? $value : null;
        }

        return count($municipalities) === 1 ? $value : null;
    }

    private function stringOrNull(mixed $value, int $max): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $value = trim($value);

        return $value === '' ? null : mb_substr($value, 0, $max);
    }

    private function numericOrNull(mixed $value): ?float
    {
        if (is_int($value)) {
            return $value >= 0 ? (float) $value : null;
        }

        if (is_float($value)) {
            return is_finite($value) && $value >= 0 ? $value : null;
        }

        if (is_string($value) && is_numeric($value)) {
            $number = (float) $value;

            return is_finite($number) && $number >= 0 ? $number : null;
        }

        return null;
    }

    /**
     * @return array<string, mixed>
     */
    private function appliedFilters(
        ?string $query,
        ?string $category,
        ?string $municipality,
        ?string $barangay,
        ?float $minPrice,
        ?float $maxPrice,
        ?string $priceType,
        string $sort
    ): array {
        return [
            'q' => $query,
            'category' => $category,
            'municipality' => $municipality,
            'barangay' => $barangay,
            'min_price' => $minPrice,
            'max_price' => $maxPrice,
            'price_type' => $priceType,
            'sort' => $sort,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function contextFilters(
        ?string $query,
        ?string $category,
        ?string $municipality,
        ?string $barangay,
        ?float $minPrice,
        ?float $maxPrice,
        ?string $priceType,
        string $sort,
        bool $anyBudget = false,
        bool $includeSold = false
    ): array {
        return [
            'q' => $query,
            'category' => $category,
            'municipality' => $municipality,
            'barangay' => $barangay,
            'min_price' => $minPrice,
            'max_price' => $maxPrice,
            'price_type' => $priceType,
            'sort' => $sort,
            'any_budget' => $anyBudget,
            'include_sold' => $includeSold === true,
        ];
    }
}
