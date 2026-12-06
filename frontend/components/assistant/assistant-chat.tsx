"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { sendAssistantMessage } from "@/lib/api/assistant";
import type {
  AssistantAppliedFilters,
  AssistantChatResponse,
  AssistantConversationContext,
  Listing,
} from "@/lib/api/types";
import AssistantFilters from "./assistant-filters";
import AssistantMessage from "./assistant-message";
import AssistantSoldListingCard from "./assistant-sold-listing-card";
import ListingCard from "@/components/listings/listing-card";
import {
  ASSISTANT_DEFAULT_SIZE,
  ASSISTANT_MAX_SIZE,
  ASSISTANT_MIN_SIZE,
  ASSISTANT_NAME,
  ASSISTANT_RESIZE_STEP,
  ASSISTANT_SIZE_STORAGE_KEY,
  ASSISTANT_SIZE_STORAGE_VERSION,
} from "./assistant-config";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

interface AssistantSize {
  width: number;
  height: number;
}

const MAX_MESSAGE_LENGTH = 500;
const INITIAL_MESSAGE = `Hi! I'm ${ASSISTANT_NAME}. What are you looking for today?`;

const SUGGESTED_PROMPTS = [
  "Find bikes under ₱5,000 in Naga City.",
  "Show me secondhand motorcycles.",
  "Find affordable phones in Camarines Sur.",
];

function clampSize(size: AssistantSize, viewportWidth: number, viewportHeight: number): AssistantSize {
  const maxWidth = Math.max(
    ASSISTANT_MIN_SIZE.width,
    Math.min(ASSISTANT_MAX_SIZE.width, viewportWidth - 40),
  );
  const maxHeight = Math.max(
    ASSISTANT_MIN_SIZE.height,
    Math.min(ASSISTANT_MAX_SIZE.height, viewportHeight - 40),
  );

  return {
    width: Math.min(Math.max(size.width, ASSISTANT_MIN_SIZE.width), maxWidth),
    height: Math.min(Math.max(size.height, ASSISTANT_MIN_SIZE.height), maxHeight),
  };
}

function loadSavedSize(): AssistantSize | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(ASSISTANT_SIZE_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as {
      version?: number;
      width?: unknown;
      height?: unknown;
    };

    if (parsed.version !== ASSISTANT_SIZE_STORAGE_VERSION) return null;
    if (typeof parsed.width !== "number" || typeof parsed.height !== "number") return null;
    if (!Number.isFinite(parsed.width) || !Number.isFinite(parsed.height)) return null;

    const width = Math.min(
      Math.max(parsed.width, ASSISTANT_MIN_SIZE.width),
      ASSISTANT_MAX_SIZE.width,
    );
    const height = Math.min(
      Math.max(parsed.height, ASSISTANT_MIN_SIZE.height),
      ASSISTANT_MAX_SIZE.height,
    );

    return { width, height };
  } catch {
    return null;
  }
}

export default function AssistantChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 639px)").matches
      : false,
  );
  const [viewport, setViewport] = useState(() =>
    typeof window === "undefined"
      ? { width: 1280, height: 800 }
      : { width: window.innerWidth, height: window.innerHeight },
  );
  const [preferredSize, setPreferredSize] = useState<AssistantSize>(() => {
    if (typeof window === "undefined") return ASSISTANT_DEFAULT_SIZE;
    return loadSavedSize() ?? ASSISTANT_DEFAULT_SIZE;
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [previousSize, setPreviousSize] = useState<AssistantSize>(ASSISTANT_DEFAULT_SIZE);
  const [isResizing, setIsResizing] = useState(false);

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
  const [conversationContext, setConversationContext] =
    useState<AssistantConversationContext | null>(null);
  const [soldListings, setSoldListings] = useState<Listing[]>([]);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const dragStateRef = useRef<{
    axis: "width" | "height" | "both";
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);
  const persistPreferenceRef = useRef(false);
  const requestCounterRef = useRef(0);
  const activeRequestIdRef = useRef<number | null>(null);

  const displaySize = isFullscreen
    ? {
        width: Math.max(ASSISTANT_MIN_SIZE.width, viewport.width - 40),
        height: Math.max(ASSISTANT_MIN_SIZE.height, viewport.height - 40),
      }
    : clampSize(preferredSize, viewport.width || 1280, viewport.height || 800);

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
    activeRequestIdRef.current = null;
    setLoading(false);
    setMessages([{ role: "assistant", text: INITIAL_MESSAGE }]);
    setListings([]);
    setSoldListings([]);
    setFilters(null);
    setConversationContext(null);
    setFallback(false);
    setError(null);
    setLatestAssistantReply("");
  }

  function resetSize() {
    persistPreferenceRef.current = false;
    setPreferredSize(ASSISTANT_DEFAULT_SIZE);

    if (isFullscreen) {
      setPreviousSize(ASSISTANT_DEFAULT_SIZE);
    }

    try {
      window.localStorage.removeItem(ASSISTANT_SIZE_STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
  }

  function toggleFullscreen() {
    if (isFullscreen) {
      setPreferredSize(previousSize);
      setIsFullscreen(false);
    } else {
      setPreviousSize(preferredSize);
      setIsFullscreen(true);
    }
  }

  function updateSize(widthDelta: number, heightDelta: number) {
    setPreferredSize((current) => {
      const next = {
        width: current.width + widthDelta,
        height: current.height + heightDelta,
      };

      return clampSize(next, window.innerWidth, window.innerHeight);
    });
  }

  function beginResize(axis: "width" | "height" | "both", event: React.PointerEvent<HTMLDivElement>) {
    if (isMobile || isFullscreen) return;

    event.preventDefault();
    event.stopPropagation();

    dragStateRef.current = {
      axis,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: preferredSize.width,
      startHeight: preferredSize.height,
    };

    persistPreferenceRef.current = true;
    setIsResizing(true);
  }

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mobileQuery = window.matchMedia("(max-width: 639px)");
    const updateViewport = () => {
      setIsMobile(mobileQuery.matches);
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };

    updateViewport();
    mobileQuery.addEventListener("change", updateViewport);
    window.addEventListener("resize", updateViewport);

    return () => {
      mobileQuery.removeEventListener("change", updateViewport);
      window.removeEventListener("resize", updateViewport);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || isMobile || isFullscreen) return;

    if (!persistPreferenceRef.current) return;

    try {
      window.localStorage.setItem(
        ASSISTANT_SIZE_STORAGE_KEY,
        JSON.stringify({
          version: ASSISTANT_SIZE_STORAGE_VERSION,
          width: preferredSize.width,
          height: preferredSize.height,
        }),
      );
    } catch {
      // Ignore storage failures.
    }
  }, [preferredSize, isMobile, isFullscreen]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeChat();
        return;
      }

      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isResizing) return;

    conversationRef.current?.scrollTo({
      top: conversationRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, loading, isOpen, isResizing]);

  useEffect(() => {
    if (!isResizing) return;

    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    function handlePointerMove(event: PointerEvent) {
      const drag = dragStateRef.current;
      if (!drag) return;

      const widthDelta = drag.axis === "height" ? 0 : drag.startX - event.clientX;
      const heightDelta = drag.axis === "width" ? 0 : drag.startY - event.clientY;

      setPreferredSize(
        clampSize(
          {
            width: drag.startWidth + widthDelta,
            height: drag.startHeight + heightDelta,
          },
          window.innerWidth,
          window.innerHeight,
        ),
      );
    }

    function handlePointerEnd() {
      dragStateRef.current = null;
      setIsResizing(false);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);

    return () => {
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
    };
  }, [isResizing]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = message.trim();
    if (!trimmed || loading) return;

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    const requestId = ++requestCounterRef.current;
    activeRequestIdRef.current = requestId;

    setError(null);
    setMessages((current) => [...current, { role: "user", text: trimmed }]);
    setMessage("");
    setLoading(true);

    try {
      const response: AssistantChatResponse = await sendAssistantMessage({
        message: trimmed,
        ...(conversationContext && conversationContext.pending.length > 0
          ? { context: conversationContext }
          : {}),
      });

      if (activeRequestIdRef.current !== requestId) {
        return;
      }

      const reply = response.data.reply;
      const clarificationRequired = response.data.clarification.required === true;

      setMessages((current) => [
        ...current,
        { role: "assistant", text: reply },
      ]);
      setLatestAssistantReply(reply);
      setListings(response.data.listings);
      setSoldListings(response.data.sold_listings ?? []);
      setFilters(response.data.applied_filters);
      setConversationContext(
        clarificationRequired
          ? response.data.conversation_context ?? null
          : null,
      );
      setFallback(response.data.fallback);
    } catch (caught) {
      if (activeRequestIdRef.current !== requestId) {
        return;
      }

      const apiError = caught instanceof ApiError ? caught : null;

      let userMessage = "Something went wrong. Please try again later.";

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
      setSoldListings([]);
      setFilters(null);
      setFallback(true);

      if (apiError?.status === 422) {
        setConversationContext(null);
      }
    } finally {
      if (activeRequestIdRef.current === requestId) {
        setLoading(false);
        window.setTimeout(() => {
          textareaRef.current?.focus();
        }, 0);
      }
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

  function handleResizeKeyDown(
    axis: "width" | "height",
    event: React.KeyboardEvent<HTMLDivElement>,
  ) {
    const isResizeKey =
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "ArrowUp" ||
      event.key === "ArrowDown" ||
      event.key === "Home" ||
      event.key === "End";

    if (!isResizeKey) return;

    persistPreferenceRef.current = true;

    let widthDelta = 0;
    let heightDelta = 0;

    if (axis === "width") {
      if (event.key === "ArrowLeft") widthDelta = ASSISTANT_RESIZE_STEP;
      if (event.key === "ArrowRight") widthDelta = -ASSISTANT_RESIZE_STEP;
      if (event.key === "Home") {
        setPreferredSize((current) => ({
          ...current,
          width: ASSISTANT_MIN_SIZE.width,
        }));
        event.preventDefault();
        return;
      }
      if (event.key === "End") {
        setPreferredSize((current) => ({
          ...current,
          width: Math.min(
            ASSISTANT_MAX_SIZE.width,
            Math.max(ASSISTANT_MIN_SIZE.width, window.innerWidth - 40),
          ),
        }));
        event.preventDefault();
        return;
      }
    } else {
      if (event.key === "ArrowUp") heightDelta = ASSISTANT_RESIZE_STEP;
      if (event.key === "ArrowDown") heightDelta = -ASSISTANT_RESIZE_STEP;
      if (event.key === "Home") {
        setPreferredSize((current) => ({
          ...current,
          height: ASSISTANT_MIN_SIZE.height,
        }));
        event.preventDefault();
        return;
      }
      if (event.key === "End") {
        setPreferredSize((current) => ({
          ...current,
          height: Math.min(
            ASSISTANT_MAX_SIZE.height,
            Math.max(ASSISTANT_MIN_SIZE.height, window.innerHeight - 40),
          ),
        }));
        event.preventDefault();
        return;
      }
    }

    if (widthDelta !== 0 || heightDelta !== 0) {
      event.preventDefault();
      updateSize(widthDelta, heightDelta);
    }
  }

  const clarificationPending = conversationContext !== null;

  const drawerClassName = isMobile
    ? "fixed inset-0 z-50 flex flex-col bg-white"
    : isFullscreen
      ? "fixed inset-4 z-50 flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
      : "fixed bottom-5 right-5 z-50 flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl";

  const drawerStyle = isMobile || isFullscreen
    ? undefined
    : {
        width: `${displaySize.width}px`,
        height: `${displaySize.height}px`,
        maxWidth: "calc(100vw - 40px)",
        maxHeight: "calc(100dvh - 40px)",
      };

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        onClick={openChat}
        aria-label={`Open ${ASSISTANT_NAME}`}
        aria-expanded={isOpen}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-orange-600 px-5 py-3 text-sm font-semibold text-white shadow-xl transition hover:-translate-y-0.5 hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2"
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
        {ASSISTANT_NAME}
      </button>

      {isOpen && (
        <>
          <button
            type="button"
            aria-label="Close assistant overlay"
            className="fixed inset-0 z-40 bg-gray-900/30 backdrop-blur-[1px]"
            onClick={closeChat}
          />

          <section
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="assistant-title"
            className={drawerClassName}
            style={drawerStyle}
          >
            {!isMobile && !isFullscreen && (
              <>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Resize ${ASSISTANT_NAME} width`}
                  aria-valuemin={ASSISTANT_MIN_SIZE.width}
                  aria-valuemax={ASSISTANT_MAX_SIZE.width}
                  aria-valuenow={displaySize.width}
                  tabIndex={0}
                  onPointerDown={(event) => beginResize("width", event)}
                  onKeyDown={(event) => handleResizeKeyDown("width", event)}
                  className="absolute bottom-0 left-0 top-3 w-2 cursor-ew-resize bg-transparent focus:bg-orange-200"
                />
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label={`Resize ${ASSISTANT_NAME} height`}
                  aria-valuemin={ASSISTANT_MIN_SIZE.height}
                  aria-valuemax={ASSISTANT_MAX_SIZE.height}
                  aria-valuenow={displaySize.height}
                  tabIndex={0}
                  onPointerDown={(event) => beginResize("height", event)}
                  onKeyDown={(event) => handleResizeKeyDown("height", event)}
                  className="absolute left-3 right-0 top-0 h-2 cursor-ns-resize bg-transparent focus:bg-orange-200"
                />
                <div
                  role="separator"
                  aria-label={`Resize ${ASSISTANT_NAME} width and height`}
                  tabIndex={0}
                  onPointerDown={(event) => beginResize("both", event)}
                  onKeyDown={(event) => {
                    handleResizeKeyDown("width", event);
                    handleResizeKeyDown("height", event);
                  }}
                  className="absolute left-0 top-0 h-3 w-3 cursor-nwse-resize bg-transparent focus:bg-orange-200"
                />
              </>
            )}

            <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div className="min-w-0">
                <h2
                  id="assistant-title"
                  className="text-base font-semibold tracking-tight text-gray-900"
                >
                  {ASSISTANT_NAME}
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  Find items in your local marketplace
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={resetConversation}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-600 transition hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  New chat
                </button>
                <button
                  type="button"
                  onClick={resetSize}
                  title="Reset size"
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-500 transition hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  Reset size
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title={isFullscreen ? "Restore size" : "Expand"}
                  aria-label={isFullscreen ? "Restore assistant size" : "Expand assistant"}
                  className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    {isFullscreen ? (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 9V4H4m11 5h5V4m-5 11v5h5m-11-5H4v5"
                      />
                    ) : (
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4"
                      />
                    )}
                  </svg>
                </button>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeChat}
                  title="Minimize"
                  aria-label={`Minimize ${ASSISTANT_NAME}`}
                  className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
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
                      d="M5 12h14"
                    />
                  </svg>
                </button>
              </div>
            </header>

            <div
              ref={conversationRef}
              className="flex-1 space-y-4 overflow-y-auto px-5 py-5"
            >
              {messages.map((item, index) => (
                <AssistantMessage
                  key={`${item.role}-${index}`}
                  role={item.role}
                  text={item.text}
                />
              ))}

              {loading && (
                <div className="flex items-center gap-2 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-500">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-orange-500" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-orange-500 [animation-delay:120ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-orange-500 [animation-delay:240ms]" />
                  <span>Searching marketplace...</span>
                </div>
              )}

              {filters && <AssistantFilters filters={filters} />}

              {listings.length > 0 && (
                <div className="space-y-4">
                  {listings.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
              )}

              {soldListings.length > 0 && (
                <section aria-label="Sold listings" className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Sold out
                    </h3>
                    <span className="text-xs text-gray-500">
                      Recently sold — shown for reference
                    </span>
                  </div>
                  <div className="space-y-4">
                    {soldListings.map((listing) => (
                      <AssistantSoldListingCard
                        key={`sold-${listing.id}`}
                        listing={listing}
                      />
                    ))}
                  </div>
                </section>
              )}

              {listings.length === 0 &&
                soldListings.length === 0 &&
                !clarificationPending &&
                messages.length > 1 &&
                !loading && (
                  <p className="rounded-xl border border-dashed border-gray-200 px-4 py-3 text-sm text-gray-500">
                    No matching listings were returned.
                  </p>
                )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {error}
                </p>
              )}

              {fallback && !error && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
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
                      className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-left text-xs text-gray-700 transition hover:border-orange-300 hover:text-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="border-t border-gray-100 bg-white px-5 py-4"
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
                className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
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
