
export type PriceType = "fixed" | "free" | "contact";

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  parent_id: number | null;
  sort_order: number;
  children: Category[];
}

export interface MarketplaceLocation {
  municipality: string;
  official_name: string;
  psgc_code: string | null;
  barangays: string[];
}

export interface ListingCategory {
  id: number;
  name: string;
  slug: string;
}

export interface Listing {
  id: number;
  title: string;
  price_type: PriceType;
  price: string | null;
  currency: string;
  municipality: string | null;
  province: string | null;
  status: string;
  primary_image_url: string | null;
  created_at: string;
  category: ListingCategory;
}

export interface ListingImage {
  id: number;
  url: string;
  sort_order: number;
  is_primary: boolean;
}

export interface ListingDetail {
  id: number;
  title: string;
  description: string;
  price_type: PriceType;
  price: string | null;
  currency: string;
  municipality: string | null;
  barangay: string | null;
  province: string | null;
  status: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  category: ListingCategory;
  user: {
    id: number;
    name: string;
  };
  images: ListingImage[];
}

export interface PaginationMeta {
  current_page: number;
  from: number | null;
  last_page: number;
  path: string;
  per_page: number;
  to: number | null;
  total: number;
}

export interface PaginationLinks {
  first: string | null;
  last: string | null;
  prev: string | null;
  next: string | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  links: PaginationLinks;
  meta: PaginationMeta;
}

export interface ApiResponse<T> {
  data: T;
}

export type AssistantPendingField =
  | "category"
  | "budget"
  | "municipality"
  | "barangay";

export interface AssistantAppliedFilters {
  q: string | null;
  category: string | null;
  municipality: string | null;
  barangay: string | null;
  min_price: number | null;
  max_price: number | null;
  price_type: "fixed" | "free" | "contact" | null;
  sort: "newest" | "price_asc" | "price_desc";
}

export interface AssistantContextFilters extends AssistantAppliedFilters {
  any_budget: boolean;
  include_sold: boolean;
}

export interface AssistantConversationContext {
  filters: AssistantContextFilters;
  pending: AssistantPendingField[];
}

export interface AssistantClarification {
  required: boolean;
  missing: AssistantPendingField[];
}

export interface AssistantChatRequest {
  message: string;
  context?: AssistantConversationContext;
}

export interface AssistantChatResponse {
  data: {
    reply: string;
    listings: Listing[];
    sold_listings: Listing[];
    applied_filters: AssistantAppliedFilters;
    clarification: AssistantClarification;
    conversation_context: AssistantConversationContext | null;
    fallback: boolean;
    meta: {
      total: number;
      per_page: number;
      current_page: number;
    };
  };
}
