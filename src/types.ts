export type MessageRole = "user" | "assistant";

export interface RetryPayload {
  /** Local File if the upload still needs to happen (Step 1 failed). */
  file?: File;
  /** Already-uploaded image_url to reuse if Step 1 succeeded and Step 2 failed. */
  imageUrl?: string;
  question: string;
  sessionId: string;
  /** Preview URL shown on the user bubble if this turn included a new image. */
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  imageUrl?: string;
  createdAt: number;
  isError?: boolean;
  retryPayload?: RetryPayload;
}

export interface PendingImage {
  file: File;
  previewUrl: string;
  name: string;
  sizeBytes: number;
}
