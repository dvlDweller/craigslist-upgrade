<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Listing;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

class ListingSearchService
{
    /**
     * @param  array<string, mixed>  $filters
     */
    public function search(array $filters, string $status = Listing::STATUS_ACTIVE): LengthAwarePaginator
    {
        $query = Listing::query()
            ->where('status', $status)
            ->with([
                'category:id,name,slug',
                'user:id,name',
                'images' => fn ($query) => $query
                    ->orderByDesc('is_primary')
                    ->orderBy('sort_order'),
            ]);

        $category = $filters['category'] ?? null;
        $search = $filters['q'] ?? null;
        $municipalities = $filters['municipality'] ?? null;
        $barangay = $filters['barangay'] ?? null;
        $minPrice = $filters['min_price'] ?? null;
        $maxPrice = $filters['max_price'] ?? null;
        $priceType = $filters['price_type'] ?? null;

        if ($category !== null) {
            $selected = Category::where('slug', $category)
                ->where('is_active', true)
                ->first();

            $isRoot = $selected !== null && $selected->parent_id === null;
            $isDirectChildOfActiveRoot = false;

            if ($selected !== null && $selected->parent_id !== null) {
                $parent = $selected->parent;
                $isDirectChildOfActiveRoot = $parent !== null
                    && $parent->is_active
                    && $parent->parent_id === null;
            }

            if ($selected === null || (! $isRoot && ! $isDirectChildOfActiveRoot)) {
                $query->whereRaw('1 = 0');
            } elseif ($isRoot) {
                $rootId = $selected->id;
                $query->whereHas('category', function (Builder $query) use ($rootId): void {
                    $query->where('id', $rootId)
                        ->orWhere(function (Builder $query) use ($rootId): void {
                            $query->where('parent_id', $rootId)
                                ->where('is_active', true);
                        });
                });
            } else {
                $query->where('category_id', $selected->id);
            }
        }

        if ($search !== null && $search !== '') {
            $query->where(function (Builder $query) use ($search): void {
                $query->where('title', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        if (is_array($municipalities) && $municipalities !== []) {
            $query->whereIn('municipality', $municipalities);
        }

        if ($barangay !== null && $barangay !== '') {
            $query->where('barangay', $barangay);
        }

        if ($minPrice !== null || $maxPrice !== null) {
            $query->where('price_type', Listing::PRICE_TYPE_FIXED);

            if ($minPrice !== null) {
                $query->where('price', '>=', $minPrice);
            }

            if ($maxPrice !== null) {
                $query->where('price', '<=', $maxPrice);
            }
        }

        if ($priceType !== null && $priceType !== '') {
            $query->where('price_type', $priceType);
        }

        $sort = $filters['sort'] ?? 'newest';

        match ($sort) {
            'price_asc' => $query->orderByRaw('price is null, price asc')->orderBy('id'),
            'price_desc' => $query->orderByRaw('price is null, price desc')->orderBy('id'),
            default => $query->orderByDesc('created_at')->orderBy('id'),
        };

        $perPage = (int) ($filters['per_page'] ?? 15);
        $page = (int) ($filters['page'] ?? 1);

        return $query->paginate($perPage, ['*'], 'page', $page);
    }
}
