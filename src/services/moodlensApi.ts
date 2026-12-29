import { REQUEST_TIMEOUT_MS, UPLOAD_API_URL, WEBHOOK_URL } from "../config";

export class ApiRequestError extends Error {
  readonly kind: "timeout" | "network" | "server" | "invalid_response";

  constructor(
    message: string,
    kind: "timeout" | "network" | "server" | "invalid_response"
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.kind = kind;
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  let didTimeout = false;

  const timerId = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timerId);
      throw new DOMException("Aborted", "AbortError");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (error) {
    if (didTimeout) {
      throw new ApiRequestError(
        "The request took longer than 2 minutes and timed out. Please try again.",
        "timeout"
      );
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiRequestError(
      "Could not reach the server. Please check your connection and try again.",
      "network"
    );
  } finally {
    window.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Step 1: Upload the chosen image once as multipart/form-data (field "file").
 * Returns the hosted image_url to reuse across follow-up questions.
 */
export async function uploadImage(
  file: File,
  externalSignal?: AbortSignal
): Promise<string> {
  const baseUrl = UPLOAD_API_URL.replace(/\/+$/, "");
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetchWithTimeout(
    `${baseUrl}/upload`,
    {
      method: "POST",
      body: formData,
    },
    REQUEST_TIMEOUT_MS,
    externalSignal
  );

  if (!response.ok) {
    throw new ApiRequestError(
      "We couldn't upload your photo right now. Please try again.",
      "server"
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiRequestError(
      "The upload service returned an unexpected response. Please try again.",
      "invalid_response"
    );
  }

  const imageUrl =
    data && typeof data === "object" && "image_url" in data
      ? (data as { image_url?: unknown }).image_url
      : undefined;

  if (typeof imageUrl !== "string" || !imageUrl.trim()) {
    throw new ApiRequestError(
      "The upload service didn't return an image link. Please try again.",
      "invalid_response"
    );
  }

  return imageUrl.trim();
}

/**
 * Step 2: Ask a question about the uploaded image via the webhook endpoint.
 */
export async function askExpressionWebhook(
  params: {
    imageUrl: string;
    question: string;
    sessionId: string;
  },
  externalSignal?: AbortSignal
): Promise<string> {
  const response = await fetchWithTimeout(
    WEBHOOK_URL,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image_url: params.imageUrl,
        question: params.question,
        sessionId: params.sessionId,
      }),
    },
    REQUEST_TIMEOUT_MS,
    externalSignal
  );

  if (!response.ok) {
    throw new ApiRequestError(
      "We couldn't analyze that photo right now. Please try again.",
      "server"
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiRequestError(
      "The analysis service returned an unexpected response. Please try again.",
      "invalid_response"
    );
  }

  const answer =
    data && typeof data === "object" && "answer" in data
      ? (data as { answer?: unknown }).answer
      : undefined;

  if (typeof answer !== "string" || !answer.trim()) {
    throw new ApiRequestError(
      "No answer was returned for this photo. Please try again.",
      "invalid_response"
    );
  }

  return answer.trim();
}
