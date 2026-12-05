// Flyer-extraction provider contract (architecture §4.7). Production code has exactly one
// implementation (gemini.ts). Tests replace that module with a fake via vi.mock; no fake
// provider and no switch to one exist in src/ (D-068, Hari: "never in a prod build").

export type FlyerImage = { mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string };

export interface FlyerProvider {
  /**
   * Sends ONLY the image (plus the fixed system prompt and schema) to the model and returns
   * its raw text answer, which the caller treats as untrusted and validates with Zod.
   * Must stop when `signal` aborts (the route's 15 s budget).
   */
  extract(image: FlyerImage, signal: AbortSignal): Promise<string>;
}
