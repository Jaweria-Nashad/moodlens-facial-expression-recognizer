import { useEffect, useRef, type KeyboardEvent } from "react";
import { ArrowUp, Camera, ImagePlus, Loader2, X } from "lucide-react";
import { QUICK_QUESTIONS } from "../config";
import type { PendingImage } from "../types";
import { formatFileSize } from "../utils/validation";

interface ComposerProps {
  question: string;
  onQuestionChange: (value: string) => void;
  pendingImage: PendingImage | null;
  onRemovePendingImage: () => void;
  onPickImageClick: () => void;
  onCameraClick: () => void;
  onSend: (overrideQuestion?: string) => void;
  isBusy: boolean;
  hasAnyImage: boolean;
}

export function Composer({
  question,
  onQuestionChange,
  pendingImage,
  onRemovePendingImage,
  onPickImageClick,
  onCameraClick,
  onSend,
  isBusy,
  hasAnyImage,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [question]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!isBusy) {
        onSend();
      }
    }
  };

  return (
    <div className="border-t border-[#EFE3B8] bg-[#FFFDF5] px-4 pb-4 pt-3 sm:px-5">
      {/* Quick question buttons */}
      <div
        className="mb-3 flex flex-wrap items-center gap-2"
        aria-label="Quick questions"
      >
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={isBusy}
            onClick={() => onSend(q)}
            className="min-h-[36px] whitespace-nowrap rounded-xl border border-[#E8D9A0] bg-[#FFFBEA] px-3 py-1.5 text-[13px] font-medium text-[#1F2937] transition-colors duration-150 hover:border-[#FACC15] hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Thumbnail preview before sending */}
      {pendingImage && (
        <div className="animate-msg-enter mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[#EFE3B8] bg-white p-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={pendingImage.previewUrl}
              alt="Selected photo preview"
              className="h-14 w-14 shrink-0 rounded-xl bg-[#FFFBEA] object-cover"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#1F2937]">
                {pendingImage.name}
              </p>
              <p className="text-xs text-[#57534E] tabular-nums">
                {formatFileSize(pendingImage.sizeBytes)} · Ready to send
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRemovePendingImage}
            disabled={isBusy}
            aria-label="Remove selected image"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#57534E] transition-colors duration-150 hover:bg-[#FEF3C7] hover:text-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Input bar */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isBusy) {
            onSend();
          }
        }}
        className="flex items-end gap-2 rounded-2xl border border-[#E5D69E] bg-white p-2 transition-colors focus-within:border-[#1F2937]"
      >
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onPickImageClick}
            disabled={isBusy}
            aria-label="Add photo from device"
            title="Add photo"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#1F2937] transition-colors duration-150 hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onCameraClick}
            disabled={isBusy}
            aria-label="Take a photo with camera"
            title="Take photo"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#1F2937] transition-colors duration-150 hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Camera className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <label htmlFor="moodlens-question-input" className="sr-only">
          Ask a question about the facial expression
        </label>
        <textarea
          ref={textareaRef}
          id="moodlens-question-input"
          rows={1}
          value={question}
          disabled={isBusy}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            hasAnyImage
              ? "Ask about this expression..."
              : "Add a photo first, or type a question..."
          }
          className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent px-1 py-2.5 text-[15px] leading-snug text-[#1F2937] placeholder:text-[#78716C] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={isBusy}
          aria-label={isBusy ? "Sending message" : "Send message"}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FACC15] px-4 text-sm font-semibold text-[#1F2937] transition-colors duration-150 hover:bg-[#EAB308] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{isBusy ? "Waiting..." : "Send"}</span>
        </button>
      </form>
    </div>
  );
}
