import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { FLYER_RESPONSE_JSON_SCHEMA } from "@/schemas/flyer-extraction";
import { FLYER_SYSTEM_PROMPT } from "./prompt";
import type { FlyerProvider } from "./provider";

// Google Gemini flyer provider (server-only: imported by the route handler and the local
// evaluation runner, never by client components). The key is read from process.env at
// call time and is never logged or returned (NFR-02, SEC-10).

/**
 * D-073 (Hari, P027): chosen on measured latency + accuracy in the spike, not on recency.
 * gemini-3.8-flash timed out the 15 s budget on every call (provider overload, 503);
 * gemini-3.6-flash answered in 1.5–1.8 s at thinking LOW with 24/24 fields correct.
 * Changing the model is a reviewed code change (ai-context/model-selection.md).
 */
export const FLYER_MODEL = "gemini-3.6-flash";

export class ProviderNotConfiguredError extends Error {
  constructor() {
    super("Flyer provider is not configured");
    this.name = "ProviderNotConfiguredError";
  }
}

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new ProviderNotConfiguredError();
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

export const geminiFlyerProvider: FlyerProvider = {
  async extract(image, signal) {
    const res = await getClient().models.generateContent({
      model: FLYER_MODEL,
      // The image is the ONLY user content (FR-39): no account data, no form values.
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: image.mimeType, data: image.base64 } }] }],
      config: {
        systemInstruction: FLYER_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: FLYER_RESPONSE_JSON_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        temperature: 0,
        maxOutputTokens: 1024,
        // The SDK would otherwise re-send the request on a CONTINUATION finish, outside
        // the single-request budget. No retryOptions → no SDK retries.
        automaticContinuation: false,
        abortSignal: signal,
      },
    });
    return res.text ?? "";
  },
};
