interface AssistantMessageProps {
  role: "user" | "assistant";
  text: string;
}

export default function AssistantMessage({ role, text }: AssistantMessageProps) {
  const isUser = role === "user";

  return (
    <div
      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
        isUser
          ? "ml-auto bg-orange-600 text-white"
          : "border border-gray-200 bg-white text-gray-900"
      }`}
    >
      <p className="whitespace-pre-wrap break-words">{text}</p>
    </div>
  );
}
