import type { AssistantAppliedFilters } from "@/lib/api/types";

interface AssistantFiltersProps {
  filters: AssistantAppliedFilters;
}

function filterLabel(key: string, value: string | number | null): string | null {
  if (value === null || value === "") return null;

  const labels: Record<string, string> = {
    q: "Query",
    category: "Category",
    municipality: "Location",
    barangay: "Barangay",
    min_price: "Min price",
    max_price: "Max price",
    price_type: "Price type",
    sort: "Sort",
  };

  return `${labels[key] ?? key}: ${value}`;
}

export default function AssistantFilters({
  filters,
}: AssistantFiltersProps) {
  const chips = Object.entries(filters)
    .map(([key, value]) => filterLabel(key, value))
    .filter((value): value is string => value !== null);

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <span
          key={chip}
          className="rounded-full border border-orange-100 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-700"
        >
          {chip}
        </span>
      ))}
    </div>
  );
}
