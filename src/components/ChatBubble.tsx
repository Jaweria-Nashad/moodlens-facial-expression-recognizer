import { useState } from "react";
import { AlertCircle, ImageOff, RotateCcw } from "lucide-react";
import type { ChatMessage, RetryPayload } from "../types";

interface ChatBubbleProps {
  message: ChatMessage;
  isBusy: boolean;
  onRetry: (messageId: string, payload: RetryPayload) => void;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function MessageImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="mb-2 flex h-36 w-48 items-center justify-center gap-2 rounded-xl bg-[#FEF3C7] text-xs font-medium text-[#57534E]">
        <ImageOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Preview unavailable</span>
      </div>
    );
  }

  return (
    <div className="mb-2 overflow-hidden rounded-xl bg-[#FFFBEA]">
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="max-h-60 w-full max-w-[260px] object-cover"
      />
    </div>
  );
}

export function ChatBubble({ message, isBusy, onRetry }: ChatBubbleProps) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="animate-msg-enter flex flex-col items-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#FACC15] px-4 py-3 text-[#1F2937] sm:max-w-[75%]">
          {message.imageUrl && (
            <MessageImage src={message.imageUrl} alt="Uploaded photo for expression recognition" />
          )}
          <p className="whitespace-pre-wrap break-words text-[15px] font-medium leading-relaxed">
            {message.text}
          </p>
        </div>
        <span className="mt-1 px-1 text-[11px] text-[#57534E] tabular-nums">
          {formatTime(message.createdAt)}
        </span>
      </div>
    );
  }

  if (message.isError) {
    return (
      <div className="animate-msg-enter flex flex-col items-start">
        <div
          role="alert"
          className="max-w-[90%] rounded-2xl rounded-bl-sm border border-[#F5C2C0] bg-[#FEF2F2] px-4 py-3 text-[#1F2937] sm:max-w-[80%]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] leading-relaxed text-[#7F1D1D]">
                {message.text}
              </p>
              {message.retryPayload && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRetry(message.id, message.retryPayload!)}
                  className="mt-2.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FACC15] px-3.5 py-1.5 text-sm font-semibold text-[#1F2937] transition-colors duration-150 hover:bg-[#EAB308] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          </div>
        </div>
        <span className="mt-1 px-1 text-[11px] text-[#57534E] tabular-nums">
          {formatTime(message.createdAt)}
        </span>
      </div>
    );
  }

  return (
    <div className="animate-msg-enter flex flex-col items-start">
      <div className="max-w-[88%] rounded-2xl rounded-bl-sm border border-[#EFE3B8] bg-[#FFFDF2] px-4 py-3 text-[#1F2937] sm:max-w-[78%]">
        <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
          {message.text}
        </p>
      </div>
      <span className="mt-1 px-1 text-[11px] text-[#57534E] tabular-nums">
        MoodLens · {formatTime(message.createdAt)}
      </span>
    </div>
  );
}
