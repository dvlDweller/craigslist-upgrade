<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\ListListingsRequest;
use App\Http\Resources\ListingDetailResource;
use App\Http\Resources\ListingResource;
use App\Models\Listing;
use App\Services\ListingSearchService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ListingController extends Controller
{
    public function index(ListListingsRequest $request): AnonymousResourceCollection
    {
        $validated = $request->validated();

        $filters = [
            'category' => $validated['category'] ?? null,
            'q' => $validated['q'] ?? null,
            'municipality' => $validated['municipality'] ?? null,
            'barangay' => $validated['barangay'] ?? null,
            'min_price' => $validated['min_price'] ?? null,
            'max_price' => $validated['max_price'] ?? null,
            'price_type' => $validated['price_type'] ?? null,
            'sort' => $validated['sort'] ?? 'newest',
            'per_page' => $validated['per_page'] ?? 15,
            'page' => $validated['page'] ?? 1,
        ];

        $listings = app(ListingSearchService::class)->search($filters);

        return ListingResource::collection($listings);
    }

    public function show(Listing $listing): ListingDetailResource
    {
        abort_if($listing->status !== Listing::STATUS_ACTIVE, 404);

        $listing->load([
            'category:id,name,slug',
            'user:id,name',
            'images' => fn ($query) => $query
                ->orderByDesc('is_primary')
                ->orderBy('sort_order'),
        ]);

        return new ListingDetailResource($listing);
    }
}
