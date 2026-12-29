import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { AlertCircle, Camera, ImagePlus, Info, RotateCcw, Upload, X } from "lucide-react";
import {
  DEFAULT_QUESTION,
  EXPRESSION_CATEGORIES,
} from "./config";
import { BrandMark } from "./components/BrandMark";
import { ChatBubble } from "./components/ChatBubble";
import { Composer } from "./components/Composer";
import {
  ApiRequestError,
  askExpressionWebhook,
  uploadImage,
} from "./services/moodlensApi";
import type { ChatMessage, PendingImage, RetryPayload } from "./types";
import {
  createMessageId,
  createSessionId,
  validateImageFile,
} from "./utils/validation";

type BusyPhase = "uploading" | "analyzing" | null;

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [busyPhase, setBusyPhase] = useState<BusyPhase>(null);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const dragCounterRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const isBusy = busyPhase !== null;
  const hasAnyImage = Boolean(pendingImage || activeImageUrl);
  const canReset = messages.length > 0 || Boolean(pendingImage) || Boolean(activeImageUrl) || Boolean(inlineNotice);

  // Auto-scroll to latest message or loading indicator
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busyPhase]);

  // Clean up object URLs and abort any in-flight request on unmount
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      abortControllerRef.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const revokeUrl = useCallback((url: string) => {
    if (objectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      objectUrlsRef.current.delete(url);
    }
  }, []);

  const stageImageFile = useCallback(
    (file: File) => {
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setInlineNotice(validation.error || "Please choose a valid JPG, PNG, or WEBP image under 10 MB.");
        return;
      }

      setInlineNotice(null);
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(previewUrl);

      setPendingImage((previous) => {
        if (previous) {
          revokeUrl(previous.previewUrl);
        }
        return {
          file,
          previewUrl,
          name: file.name || "pasted-image",
          sizeBytes: file.size,
        };
      });
    },
    [revokeUrl]
  );

  // Global paste listener so users can press Ctrl+V / Cmd+V anywhere
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (isBusy) return;
      const items = event.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            stageImageFile(file);
            return;
          }
        }
      }

      // Fallback: check clipboard files list
      const files = event.clipboardData?.files;
      if (files && files.length > 0) {
        const first = files[0];
        if (first.type.startsWith("image/")) {
          event.preventDefault();
          stageImageFile(first);
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isBusy, stageImageFile]);

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      stageImageFile(file);
    }
    event.target.value = "";
  };

  const handleRemovePendingImage = () => {
    setPendingImage((previous) => {
      if (previous) {
        revokeUrl(previous.previewUrl);
      }
      return null;
    });
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;

    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current.clear();

    setMessages([]);
    setPendingImage(null);
    setActiveImageUrl(null);
    setActiveSessionId(null);
    setQuestion("");
    setBusyPhase(null);
    setInlineNotice(null);
    setIsDragging(false);
    dragCounterRef.current = 0;
  };

  const executePipeline = useCallback(
    async (params: {
      file?: File;
      imageUrl?: string;
      question: string;
      sessionId: string;
      previewUrl?: string;
    }) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      let resolvedImageUrl = params.imageUrl;

      try {
        // Step 1: Upload image once if we do not already have its image_url
        if (!resolvedImageUrl) {
          if (!params.file) {
            throw new ApiRequestError(
              "Please add a photo first before asking a question.",
              "invalid_response"
            );
          }
          setBusyPhase("uploading");
          resolvedImageUrl = await uploadImage(params.file, controller.signal);
          if (controller.signal.aborted) return;

          setActiveImageUrl(resolvedImageUrl);
          setActiveSessionId(params.sessionId);
        }

        // Step 2: Ask the webhook about the uploaded image
        setBusyPhase("analyzing");
        const answer = await askExpressionWebhook(
          {
            imageUrl: resolvedImageUrl,
            question: params.question,
            sessionId: params.sessionId,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;

        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: "assistant",
            text: answer,
            createdAt: Date.now(),
          },
        ]);
      } catch (error) {
        if (
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        const friendlyMessage =
          error instanceof ApiRequestError
            ? error.message
            : "Something went wrong while processing your request. Please try again.";

        const retryPayload: RetryPayload = resolvedImageUrl
          ? {
              // Upload already succeeded — reuse image_url on retry
              imageUrl: resolvedImageUrl,
              question: params.question,
              sessionId: params.sessionId,
            }
          : {
              file: params.file,
              question: params.question,
              sessionId: params.sessionId,
              previewUrl: params.previewUrl,
            };

        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: "assistant",
            text: friendlyMessage,
            createdAt: Date.now(),
            isError: true,
            retryPayload,
          },
        ]);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setBusyPhase((current) => (controller.signal.aborted ? current : null));
      }
    },
    []
  );

  const handleSend = (overrideQuestion?: string) => {
    if (isBusy) return;

    const rawText = (overrideQuestion ?? question).trim();

    if (!pendingImage && !activeImageUrl) {
      setInlineNotice("Please add a photo first before asking a question.");
      return;
    }

    if (!rawText && !pendingImage) {
      setInlineNotice("Type a question or choose a quick question below.");
      return;
    }

    setInlineNotice(null);
    const finalQuestion = rawText || DEFAULT_QUESTION;

    if (pendingImage) {
      const imageToSend = pendingImage;
      const newSessionId = createSessionId();

      setPendingImage(null);
      if (overrideQuestion === undefined) {
        setQuestion("");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: "user",
          text: finalQuestion,
          imageUrl: imageToSend.previewUrl,
          createdAt: Date.now(),
        },
      ]);

      void executePipeline({
        file: imageToSend.file,
        question: finalQuestion,
        sessionId: newSessionId,
        previewUrl: imageToSend.previewUrl,
      });
      return;
    }

    // Reuse existing image_url and sessionId for follow-up questions
    if (activeImageUrl && activeSessionId) {
      if (overrideQuestion === undefined) {
        setQuestion("");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: "user",
          text: finalQuestion,
          createdAt: Date.now(),
        },
      ]);

      void executePipeline({
        imageUrl: activeImageUrl,
        question: finalQuestion,
        sessionId: activeSessionId,
      });
    }
  };

  const handleRetry = (errorMessageId: string, payload: RetryPayload) => {
    if (isBusy) return;
    setInlineNotice(null);
    setMessages((prev) => prev.filter((msg) => msg.id !== errorMessageId));
    void executePipeline(payload);
  };

  // Drag & drop handlers on the main chat container
  const hasFilePayload = (event: DragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(event)) return;
    event.preventDefault();
    dragCounterRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(event)) return;
    event.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(event)) return;
    event.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (isBusy) return;

    const file = event.dataTransfer.files?.[0];
    if (file) {
      stageImageFile(file);
    }
  };

  return (
    <div className="min-h-dvh bg-[#FFFBEA] text-[#1F2937]">
      {/* Hidden file & phone camera inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="user"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
      />

      <main className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col px-4 py-6 sm:px-6 sm:py-9">
        {/* Header */}
        <header className="mb-5 flex flex-col items-center text-center sm:mb-6">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div className="text-left">
              <h1 className="text-2xl font-bold leading-tight tracking-tight text-[#1F2937] sm:text-[28px]">
                MoodLens
              </h1>
              <p className="text-sm font-medium text-[#57534E]">
                Facial Expression Recognizer
              </p>
            </div>
          </div>
        </header>

        {/* Required notice clearly visible above the chat */}
        <section
          aria-label="Photo guidelines"
          className="mb-4 rounded-2xl border border-[#EFE0A3] bg-[#FEF9C3]/75 px-4 py-3.5 sm:px-5"
        >
          <div className="flex items-start gap-2.5">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[#92400E]"
              aria-hidden="true"
            />
            <p className="text-[13.5px] leading-relaxed text-[#1F2937] sm:text-sm">
              Only clear, front-facing human faces can be recognized and categorized.
              Animals, objects, cartoons and unclear images will not be assigned an expression.
            </p>
          </div>
        </section>

        {/* Category chips */}
        <div
          className="mb-4 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2"
          aria-label="Supported expression categories"
        >
          {EXPRESSION_CATEGORIES.map((category) => (
            <span
              key={category}
              className="rounded-lg border border-[#EFE3B8] bg-white px-2.5 py-1 text-xs font-medium text-[#1F2937]"
            >
              {category}
            </span>
          ))}
        </div>

        {/* Main centered chat card */}
        <section
          aria-label="Expression recognition chat"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative flex min-h-[470px] flex-1 flex-col overflow-hidden rounded-3xl border bg-white shadow-[0_12px_36px_-20px_rgba(120,90,10,0.28)] transition-colors duration-150 sm:min-h-[520px] ${
            isDragging ? "border-[#FACC15] ring-2 ring-[#FACC15]" : "border-[#EFE3B8]"
          }`}
        >
          {/* Drag-and-drop overlay */}
          {isDragging && (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#FFFBEA]/92 backdrop-blur-[1px]">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FACC15] text-[#1F2937]">
                <Upload className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-base font-semibold text-[#1F2937]">
                Drop your photo to attach
              </p>
              <p className="text-sm text-[#57534E]">JPG, PNG, or WEBP up to 10 MB</p>
            </div>
          )}

          {/* Chat card header */}
          <div className="flex items-center justify-between gap-4 border-b border-[#EFE3B8] bg-[#FFFDF5] px-4 py-3 sm:px-5">
            <h2 className="whitespace-nowrap text-[15px] font-semibold text-[#1F2937]">
              Chat
            </h2>
            <button
              type="button"
              onClick={handleReset}
              disabled={!canReset}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E8D9A0] bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#1F2937] transition-colors duration-150 hover:border-[#FACC15] hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New image</span>
            </button>
          </div>

          {/* Scrollable message transcript */}
          <div
            className="chat-scroll flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-5"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.length === 0 && !isBusy ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6">
                <div
                  onClick={() => !isBusy && fileInputRef.current?.click()}
                  className="group flex w-full max-w-md cursor-pointer flex-col items-center rounded-2xl border border-dashed border-[#DFCE8F] bg-[#FFFDF4] px-6 py-8 text-center transition-colors duration-150 hover:border-[#EAB308] hover:bg-[#FEF9E1]"
                >
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FACC15] text-[#1F2937] transition-transform duration-150 group-hover:scale-105">
                    <ImagePlus className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="text-base font-semibold text-[#1F2937]">
                    Add a front-facing photo
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
                    Click here, drag and drop, paste from clipboard, or take a photo with your camera.
                  </p>
                  <p className="mt-3 text-xs font-medium text-[#78716C]">
                    JPG, PNG, or WEBP · Up to 10 MB
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FACC15] px-4 py-2 text-sm font-semibold text-[#1F2937] transition-colors duration-150 hover:bg-[#EAB308] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] focus-visible:ring-offset-1"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      <span>Choose photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        cameraInputRef.current?.click();
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5D69E] bg-white px-4 py-2 text-sm font-semibold text-[#1F2937] transition-colors duration-150 hover:bg-[#FEF3C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937] focus-visible:ring-offset-1"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>Camera</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {messages.map((message) => (
                  <ChatBubble
                    key={message.id}
                    message={message}
                    isBusy={isBusy}
                    onRetry={handleRetry}
                  />
                ))}

                {isBusy && (
                  <div
                    className="animate-msg-enter flex flex-col items-start"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-sm border border-[#EFE3B8] bg-[#FFFDF2] px-4 py-3 text-sm font-medium text-[#1F2937]">
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span className="animate-dot-1 h-2 w-2 rounded-full bg-[#EAB308]" />
                        <span className="animate-dot-2 h-2 w-2 rounded-full bg-[#EAB308]" />
                        <span className="animate-dot-3 h-2 w-2 rounded-full bg-[#EAB308]" />
                      </span>
                      <span>
                        {busyPhase === "uploading"
                          ? "Uploading photo..."
                          : "Analyzing expression..."}
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Inline validation notice */}
          {inlineNotice && (
            <div
              role="alert"
              className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#F5D69B] bg-[#FEF3C7] px-3.5 py-2.5 text-sm text-[#1F2937] sm:mx-5"
            >
              <div className="flex items-center gap-2">
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-[#92400E]"
                  aria-hidden="true"
                />
                <span>{inlineNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setInlineNotice(null)}
                aria-label="Dismiss message"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#FDE68A] hover:text-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Composer */}
          <Composer
            question={question}
            onQuestionChange={(value) => {
              setQuestion(value);
              if (inlineNotice) setInlineNotice(null);
            }}
            pendingImage={pendingImage}
            onRemovePendingImage={handleRemovePendingImage}
            onPickImageClick={() => fileInputRef.current?.click()}
            onCameraClick={() => cameraInputRef.current?.click()}
            onSend={handleSend}
            isBusy={isBusy}
            hasAnyImage={hasAnyImage}
          />
        </section>

        {/* Required small disclaimer text */}
        <footer className="mt-4 px-2 text-center">
          <p className="text-xs leading-relaxed text-[#57534E]">
            Uploaded photos are saved on the server. Results describe visible expression,
            not what a person truly feels.
          </p>
        </footer>
      </main>
    </div>
  );
}
