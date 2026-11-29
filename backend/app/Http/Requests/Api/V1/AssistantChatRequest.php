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
            'context.category' => ['nullable', 'string', 'exists:categories,slug'],
            'context.municipality' => ['nullable', 'string', 'max:100'],
            'context.barangay' => ['nullable', 'string', 'max:100'],
            'context.sort' => ['nullable', 'string', Rule::in(['newest', 'price_asc', 'price_desc'])],
        ];
    }
}
