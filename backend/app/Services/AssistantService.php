<?php

namespace App\Services;

use App\Contracts\AiProvider;
use App\Models\Category;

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
            return $this->clarifyResponse('Please tell me what you are looking for.', []);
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

        $providerContext = [
            'categories' => $approvedCategories,
            'municipalities' => $approvedMunicipalities,
            'barangays' => array_keys($approvedBarangays),
        ];

        try {
            $rawIntent = $this->provider->extractIntent($message, $providerContext);
        } catch (\Throwable) {
            return $this->fallbackResponse($message);
        }

        $intent = in_array($rawIntent['intent'] ?? null, ['search_listings', 'clarify', 'unsupported'], true)
            ? $rawIntent['intent']
            : 'clarify';

        $query = $this->stringOrNull($rawIntent['query'] ?? null, 255);
        $categorySlug = $this->approvedValue($rawIntent['category_slug'] ?? null, $approvedCategories);
        $municipality = $this->approvedValue($rawIntent['municipality'] ?? null, $approvedMunicipalities);
        $barangay = $this->approvedBarangay($rawIntent['barangay'] ?? null, $municipality, $approvedBarangays);
        $priceType = $this->approvedValue($rawIntent['price_type'] ?? null, ['fixed', 'free', 'contact']);
        $sort = $this->approvedValue($rawIntent['sort'] ?? null, ['newest', 'price_asc', 'price_desc']) ?? 'newest';
        $minPrice = $this->numericOrNull($rawIntent['min_price'] ?? null);
        $maxPrice = $this->numericOrNull($rawIntent['max_price'] ?? null);

        if ($minPrice !== null && $maxPrice !== null && $maxPrice < $minPrice) {
            $maxPrice = null;
        }

        $limit = (int) ($rawIntent['limit'] ?? 8);
        $limit = max(1, min(12, $limit));

        $reply = is_string($rawIntent['reply'] ?? null) ? trim($rawIntent['reply']) : '';

        if ($intent !== 'search_listings') {
            $reply = $reply !== '' ? $reply : 'I can help you search marketplace listings. Try mentioning a category, location, or budget.';

            return [
                'reply' => $reply,
                'listings' => collect(),
                'applied_filters' => $this->appliedFilters($query, $categorySlug, $municipality, $barangay, $minPrice, $maxPrice, $priceType, $sort),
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

        return [
            'reply' => $reply,
            'listings' => $results->getCollection(),
            'applied_filters' => $this->appliedFilters($query, $categorySlug, $municipality, $barangay, $minPrice, $maxPrice, $priceType, $sort),
            'fallback' => false,
            'meta' => [
                'total' => $results->total(),
                'per_page' => $results->perPage(),
                'current_page' => $results->currentPage(),
            ],
        ];
    }

    private function fallbackResponse(string $message): array
    {
        return [
            'reply' => 'I am having trouble searching right now. Please try again or use the marketplace filters.',
            'listings' => collect(),
            'applied_filters' => $this->appliedFilters(null, null, null, null, null, null, null, 'newest'),
            'fallback' => true,
            'meta' => [
                'total' => 0,
                'per_page' => 8,
                'current_page' => 1,
            ],
        ];
    }

    private function clarifyResponse(string $reply, array $filters): array
    {
        return [
            'reply' => $reply,
            'listings' => collect(),
            'applied_filters' => $filters,
            'fallback' => false,
            'meta' => [
                'total' => 0,
                'per_page' => 8,
                'current_page' => 1,
            ],
        ];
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
}
