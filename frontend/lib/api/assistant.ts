import { apiFetch } from "@/lib/api/client";
import type { AssistantChatRequest, AssistantChatResponse } from "@/lib/api/types";

export async function sendAssistantMessage(
  payload: AssistantChatRequest,
): Promise<AssistantChatResponse> {
  return apiFetch<AssistantChatResponse>("assistant/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}
