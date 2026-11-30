interface AssistantMessageProps {
  role: "user" | "assistant";
  text: string;
}

export default function AssistantMessage({ role, text }: AssistantMessageProps) {
  const isUser = role === "user";

  return (
    <div
      className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${
        isUser
          ? "ml-auto bg-orange-600 text-white"
          : "bg-gray-100 text-gray-900"
      }`}
    >
      <p className="whitespace-pre-wrap break-words">{text}</p>
    </div>
  );
}
