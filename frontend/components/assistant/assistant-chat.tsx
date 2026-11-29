"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api/client";
import { sendAssistantMessage } from "@/lib/api/assistant";
import type {
  AssistantAppliedFilters,
  AssistantChatResponse,
  Listing,
} from "@/lib/api/types";
import AssistantFilters from "./assistant-filters";
import AssistantMessage from "./assistant-message";
import ListingGrid from "@/components/listings/listing-grid";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

const MAX_MESSAGE_LENGTH = 500;

export default function AssistantChat() {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [filters, setFilters] = useState<AssistantAppliedFilters | null>(null);
  const [fallback, setFallback] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = message.trim();
    if (!trimmed || loading) return;

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    setError(null);
    setMessages((current) => [...current, { role: "user", text: trimmed }]);
    setMessage("");
    setLoading(true);

    try {
      const response: AssistantChatResponse = await sendAssistantMessage({
        message: trimmed,
      });

      setMessages((current) => [
        ...current,
        { role: "assistant", text: response.data.reply },
      ]);
      setListings(response.data.listings);
      setFilters(response.data.applied_filters);
      setFallback(response.data.fallback);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      if (apiError?.status === 422) {
        setError(
          apiError.errors?.message?.[0] ??
            "Please check your message and try again.",
        );
      } else if (apiError?.status === 429) {
        setError("Too many requests. Please wait a moment and try again.");
      } else if (apiError?.status === 503) {
        setError("The marketplace assistant is currently unavailable.");
      } else {
        setError("Something went wrong. Please try again later.");
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: "I could not complete that search. Please try again.",
        },
      ]);
      setListings([]);
      setFilters(null);
      setFallback(true);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const form = event.currentTarget.form;
      form?.requestSubmit();
    }
  }

  return (
    <section
      aria-labelledby="assistant-heading"
      className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
    >
      <div className="mb-4">
        <h2 id="assistant-heading" className="text-lg font-semibold text-gray-900">
          Marketplace Assistant
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Describe what you are looking for and I will search active listings.
        </p>
      </div>

      <div
        aria-live="polite"
        className="mb-4 max-h-80 space-y-3 overflow-y-auto rounded-xl bg-gray-50 p-3"
      >
        {messages.length === 0 ? (
          <p className="text-sm text-gray-500">
            Try: &quot;Find bikes under 5000 in Naga City&quot;
          </p>
        ) : (
          messages.map((item, index) => (
            <AssistantMessage
              key={`${item.role}-${index}`}
              role={item.role}
              text={item.text}
            />
          ))
        )}
      </div>

      {filters && <AssistantFilters filters={filters} />}

      {listings.length > 0 && (
        <div className="mt-4">
          <ListingGrid listings={listings} />
        </div>
      )}

      {listings.length === 0 && messages.length > 0 && !loading && (
        <p className="mt-3 text-sm text-gray-500">
          No matching listings were returned.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {fallback && !error && (
        <p className="mt-3 text-sm text-amber-700">
          Showing a safe fallback response.
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <label htmlFor="assistant-message" className="sr-only">
          Marketplace search message
        </label>
        <textarea
          id="assistant-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={3}
          placeholder="Ask for listings, locations, or price ranges..."
          className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          disabled={loading}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-gray-500">
            {message.length}/{MAX_MESSAGE_LENGTH}
          </span>
          <button
            type="submit"
            disabled={loading || message.trim().length === 0}
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Searching..." : "Send"}
          </button>
        </div>
      </form>
    </section>
  );
}
