export const WEBHOOK_URL = "https://workflow01.app.n8n.cloud/webhook/expression";
export const UPLOAD_API_URL = "https://centers-tour-terrace-harry.trycloudflare.com";
export const MCP_SERVER_URL = "https://workflow01.app.n8n.cloud/mcp/expression-mcp";
// MCP_SERVER_URL is for reference only. n8n uses it internally.
// The website must never call it.

export const REQUEST_TIMEOUT_MS = 120_000;
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

export const DEFAULT_QUESTION = "Which expression category is this?";

export const QUICK_QUESTIONS = [
  "Which category is this?",
  "How confident are you?",
] as const;

export const EXPRESSION_CATEGORIES = [
  "Angry",
  "Disgust",
  "Fear",
  "Happy",
  "Neutral",
  "Sad",
  "Surprise",
] as const;
