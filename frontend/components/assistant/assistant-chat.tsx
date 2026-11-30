"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { sendAssistantMessage } from "@/lib/api/assistant";
import type {
  AssistantAppliedFilters,
  AssistantChatResponse,
  Listing,
} from "@/lib/api/types";
import AssistantFilters from "./assistant-filters";
import AssistantMessage from "./assistant-message";
import ListingCard from "@/components/listings/listing-card";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

const MAX_MESSAGE_LENGTH = 500;
const INITIAL_MESSAGE =
  "Hi! I'm your Marketplace Assistant. What are you looking for today?";

const SUGGESTED_PROMPTS = [
  "Find bikes under ₱5,000 in Naga City.",
  "Show me secondhand motorcycles.",
  "Find affordable phones in Camarines Sur.",
];

export default function AssistantChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", text: INITIAL_MESSAGE },
  ]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [filters, setFilters] = useState<AssistantAppliedFilters | null>(null);
  const [fallback, setFallback] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestAssistantReply, setLatestAssistantReply] = useState("");

  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const conversationRef = useRef<HTMLDivElement>(null);

  function openChat() {
    setIsOpen(true);
  }

  function closeChat() {
    setIsOpen(false);
    window.setTimeout(() => {
      launcherRef.current?.focus();
    }, 0);
  }

  function resetConversation() {
    setMessages([{ role: "assistant", text: INITIAL_MESSAGE }]);
    setListings([]);
    setFilters(null);
    setFallback(false);
    setError(null);
    setLatestAssistantReply("");
  }

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeChat();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    conversationRef.current?.scrollTo({
      top: conversationRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, loading, isOpen]);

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

      const reply = response.data.reply;

      setMessages((current) => [
        ...current,
        { role: "assistant", text: reply },
      ]);
      setLatestAssistantReply(reply);
      setListings(response.data.listings);
      setFilters(response.data.applied_filters);
      setFallback(response.data.fallback);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      let userMessage =
        "Something went wrong. Please try again later.";

      if (apiError?.status === 422) {
        userMessage =
          apiError.errors?.message?.[0] ??
          "Please check your message and try again.";
      } else if (apiError?.status === 429) {
        userMessage = "Too many requests. Please wait a moment and try again.";
      } else if (apiError?.status === 503) {
        userMessage = "The marketplace assistant is currently unavailable.";
      }

      setError(userMessage);
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: "I could not complete that search. Please try again.",
        },
      ]);
      setLatestAssistantReply("I could not complete that search. Please try again.");
      setListings([]);
      setFilters(null);
      setFallback(true);
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 0);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  function applySuggestedPrompt(prompt: string) {
    setMessage(prompt);
    textareaRef.current?.focus();
  }

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        onClick={openChat}
        aria-label="Open Marketplace Assistant"
        aria-expanded={isOpen}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-orange-600 px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2"
      >
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8 10h8m-8 4h5m-9 7l1.5-4.5A8 8 0 1120 12a8 8 0 01-8 8H5z"
          />
        </svg>
        Ask Marketplace
      </button>

      {isOpen && (
        <>
          <button
            type="button"
            aria-label="Close assistant overlay"
            className="fixed inset-0 z-40 bg-black/40"
            onClick={closeChat}
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="assistant-title"
            className="fixed right-0 top-0 z-50 flex h-[100dvh] w-full flex-col bg-white shadow-2xl sm:w-[420px]"
          >
            <header className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-4">
              <div>
                <h2
                  id="assistant-title"
                  className="text-lg font-semibold text-gray-900"
                >
                  Marketplace Assistant
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Find items in your local marketplace
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetConversation}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-gray-600 transition hover:bg-gray-100"
                >
                  New chat
                </button>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeChat}
                  aria-label="Close Marketplace Assistant"
                  className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100"
                >
                  <svg
                    aria-hidden="true"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
            </header>

            <div
              ref={conversationRef}
              className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
            >
              {messages.map((item, index) => (
                <AssistantMessage
                  key={`${item.role}-${index}`}
                  role={item.role}
                  text={item.text}
                />
              ))}

              {loading && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-orange-500" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-orange-500 [animation-delay:120ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-orange-500 [animation-delay:240ms]" />
                  <span>Searching marketplace...</span>
                </div>
              )}

              {filters && <AssistantFilters filters={filters} />}

              {listings.length > 0 && (
                <div className="space-y-3">
                  {listings.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
              )}

              {listings.length === 0 &&
                messages.length > 1 &&
                !loading && (
                  <p className="text-sm text-gray-500">
                    No matching listings were returned.
                  </p>
                )}

              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}

              {fallback && !error && (
                <p className="text-sm text-amber-700">
                  Showing a safe fallback response.
                </p>
              )}

              {messages.length === 1 && !loading && (
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => applySuggestedPrompt(prompt)}
                      className="rounded-full border border-gray-200 px-3 py-1 text-left text-xs text-gray-700 transition hover:border-orange-300 hover:text-orange-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="border-t border-gray-200 px-4 py-4"
            >
              <label htmlFor="assistant-message" className="sr-only">
                Marketplace search message
              </label>
              <textarea
                ref={textareaRef}
                id="assistant-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={MAX_MESSAGE_LENGTH}
                rows={3}
                placeholder="Ask for listings, locations, or price ranges..."
                className="w-full resize-none rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
                disabled={loading}
              />
              <div className="mt-3 flex items-center justify-between gap-3">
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

          <div className="sr-only" aria-live="polite">
            {latestAssistantReply}
          </div>
        </>
      )}
    </>
  );
}
