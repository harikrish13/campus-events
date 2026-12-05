import { FLYER_MAX_BYTES } from "@/features/events/flyer";
import { flyerExtractionSchema, type FlyerExtraction } from "@/schemas/flyer-extraction";
import { COULD_NOT_READ, EXTRACT_ERRORS, EXTRACT_MESSAGES, type ExtractError } from "./messages";

// Browser side of flyer autofill: calls POST /api/flyer/extract and turns every failure
// into a friendly message (never raw text). The answer is re-validated here too, so a
// malformed body can't reach the form.

export type AutofillResult = { ok: true; fields: FlyerExtraction } | { ok: false; message: string };

const TYPES = ["image/jpeg", "image/png", "image/webp"];

type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

export async function requestAutofill(file: File, fetchFn: FetchFn = fetch): Promise<AutofillResult> {
  // Friendly early checks only; the server repeats them by file signature.
  if (file.size > FLYER_MAX_BYTES) return { ok: false, message: EXTRACT_MESSAGES.too_large };
  if (!TYPES.includes(file.type)) return { ok: false, message: EXTRACT_MESSAGES.invalid_file };

  const body = new FormData();
  body.set("flyer", file);
  let res: Response;
  let json: unknown;
  try {
    res = await fetchFn("/api/flyer/extract", { method: "POST", body, cache: "no-store" });
    json = await res.json();
  } catch {
    return { ok: false, message: COULD_NOT_READ };
  }

  if (res.ok) {
    const fields = flyerExtractionSchema.safeParse((json as { fields?: unknown })?.fields);
    return fields.success ? { ok: true, fields: fields.data } : { ok: false, message: COULD_NOT_READ };
  }
  const code = (json as { error?: unknown })?.error;
  const known = EXTRACT_ERRORS.includes(code as ExtractError);
  return { ok: false, message: known ? EXTRACT_MESSAGES[code as ExtractError] : COULD_NOT_READ };
}
