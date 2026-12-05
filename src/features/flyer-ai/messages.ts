// Error contract of POST /api/flyer/extract (P027) and the friendly text for each code.
// Shared by the route handler and the upload component; never shows raw provider text.

export const EXTRACT_ERRORS = [
  "signed_out", // 401
  "invalid_file", // 400 — not a JPG/PNG/WebP by its signature, or no file
  "too_large", // 413 — over 4 MB (D-074)
  "not_allowed", // 403 — not an active, non-suspended host (RPC 42501)
  "limit", // 429 — per-host or global daily budget (RPC CP004)
  "timeout", // 504 — no answer within 15 s
  "unreadable", // 502 — provider error or output that failed the schema
  "failed", // 500 — anything else
] as const;
export type ExtractError = (typeof EXTRACT_ERRORS)[number];

export const EXTRACT_STATUS: Record<ExtractError, number> = {
  signed_out: 401,
  invalid_file: 400,
  too_large: 413,
  not_allowed: 403,
  limit: 429,
  timeout: 504,
  unreadable: 502,
  failed: 500,
};

/** US-15 AC5: the same message for timeouts, provider errors and invalid output. */
export const COULD_NOT_READ = "Couldn't read the flyer — please fill in manually.";

export const EXTRACT_MESSAGES: Record<ExtractError, string> = {
  signed_out: "Your session has ended. Please log in again.",
  invalid_file: "The flyer must be a JPG, PNG or WebP image.",
  too_large: "The flyer must be 4 MB or smaller.",
  not_allowed: "Autofill isn't available for your account.",
  limit: "Autofill has reached today's limit — please fill in manually.",
  timeout: COULD_NOT_READ,
  unreadable: COULD_NOT_READ,
  failed: COULD_NOT_READ,
};

/** Approved disclosure text (SEC-10, FR-39; Hari, P027). */
export const AI_DISCLOSURE =
  "Your flyer is sent to Google Gemini, an external AI service, to read the event details. " +
  "On the free tier Google may use uploaded images to improve its products, and human reviewers may see them — " +
  "don't upload flyers with personal information. CampusPulse doesn't store the AI's result.";
