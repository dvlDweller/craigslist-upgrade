<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AssistantChatRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'message' => ['required', 'string', 'max:500'],
            'context' => ['nullable', 'array'],
            'context.filters' => ['nullable', 'array'],
            'context.filters.category' => ['nullable', 'string', 'exists:categories,slug'],
            'context.filters.q' => ['nullable', 'string', 'max:255'],
            'context.filters.municipality' => ['nullable', 'string', 'max:100'],
            'context.filters.barangay' => ['nullable', 'string', 'max:100'],
            'context.filters.min_price' => ['nullable', 'numeric', 'min:0'],
            'context.filters.max_price' => ['nullable', 'numeric', 'min:0', 'gte:context.filters.min_price'],
            'context.filters.price_type' => ['nullable', 'string', Rule::in(['fixed', 'free', 'contact'])],
            'context.filters.sort' => ['nullable', 'string', Rule::in(['newest', 'price_asc', 'price_desc'])],
            'context.filters.any_budget' => ['nullable', 'boolean'],
            'context.filters.include_sold' => ['nullable', 'boolean'],
            'context.pending' => ['nullable', 'array'],
            'context.pending.*' => ['string', Rule::in(['category', 'budget', 'municipality', 'barangay'])],
            'context.category' => ['nullable', 'string', 'exists:categories,slug'],
            'context.municipality' => ['nullable', 'string', 'max:100'],
            'context.barangay' => ['nullable', 'string', 'max:100'],
            'context.sort' => ['nullable', 'string', Rule::in(['newest', 'price_asc', 'price_desc'])],
        ];
    }
}
