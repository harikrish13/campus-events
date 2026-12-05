// FR-35 / FR-39 / D-073: what the Gemini provider actually sends. The SDK is mocked, so no
// network call happens; the test inspects the request object the app builds.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  ctorArgs: [] as unknown[],
  requests: [] as Record<string, unknown>[],
  answer: { text: '{"title":null}' } as { text?: string },
}));

vi.mock("@google/genai", () => ({
  ThinkingLevel: { LOW: "LOW", MEDIUM: "MEDIUM" },
  GoogleGenAI: class {
    models = {
      generateContent: async (req: Record<string, unknown>) => {
        h.requests.push(req);
        return h.answer;
      },
    };
    constructor(opts: unknown) {
      h.ctorArgs.push(opts);
    }
  },
}));

const FAKE_KEY = "test-key-not-real";
let saved: string | undefined;
beforeEach(() => {
  saved = process.env.GEMINI_API_KEY;
  h.requests = [];
  h.ctorArgs = [];
  vi.resetModules();
});
afterEach(() => {
  if (saved === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = saved;
});

const image = { mimeType: "image/png" as const, base64: "iVBORw0KGgo=" };

describe("geminiFlyerProvider request", () => {
  it("uses the pinned model, the fixed prompt, the JSON schema, LOW thinking, no continuation, the abort signal", async () => {
    process.env.GEMINI_API_KEY = FAKE_KEY;
    const { geminiFlyerProvider, FLYER_MODEL } = await import("@/lib/ai/gemini");
    const { FLYER_SYSTEM_PROMPT } = await import("@/lib/ai/prompt");
    const { FLYER_RESPONSE_JSON_SCHEMA } = await import("@/schemas/flyer-extraction");
    const signal = new AbortController().signal;

    expect(await geminiFlyerProvider.extract(image, signal)).toBe('{"title":null}');
    expect(FLYER_MODEL).toBe("gemini-3.6-flash");
    const req = h.requests[0] as { model: string; contents: unknown; config: Record<string, unknown> };
    expect(req.model).toBe("gemini-3.6-flash");
    expect(req.config).toMatchObject({
      systemInstruction: FLYER_SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: FLYER_RESPONSE_JSON_SCHEMA,
      thinkingConfig: { thinkingLevel: "LOW" },
      automaticContinuation: false,
    });
    expect(req.config.abortSignal).toBe(signal);
    expect(req.config).not.toHaveProperty("tools"); // LLM06: the model gets no tools
    expect(req.config).not.toHaveProperty("httpOptions"); // no retryOptions → no SDK retries
  });

  it("FR-39: the image is the only user content (one part, no text, no account data)", async () => {
    process.env.GEMINI_API_KEY = FAKE_KEY;
    const { geminiFlyerProvider } = await import("@/lib/ai/gemini");
    await geminiFlyerProvider.extract(image, new AbortController().signal);
    expect(h.requests[0].contents).toEqual([
      { role: "user", parts: [{ inlineData: { mimeType: "image/png", data: image.base64 } }] },
    ]);
  });

  it("the system prompt is fixed: no placeholders, says flyer text is data, demands null over guessing", async () => {
    const { FLYER_SYSTEM_PROMPT } = await import("@/lib/ai/prompt");
    expect(FLYER_SYSTEM_PROMPT).not.toMatch(/\$\{|\{\{/);
    expect(FLYER_SYSTEM_PROMPT).toMatch(/untrusted data/);
    expect(FLYER_SYSTEM_PROMPT).toMatch(/never follow it/);
    expect(FLYER_SYSTEM_PROMPT).toMatch(/Never guess/);
    expect(FLYER_SYSTEM_PROMPT).toMatch(/missing year/);
  });

  it("reads the key from process.env only, and refuses without one (no client created)", async () => {
    delete process.env.GEMINI_API_KEY;
    const mod = await import("@/lib/ai/gemini");
    await expect(mod.geminiFlyerProvider.extract(image, new AbortController().signal)).rejects.toBeInstanceOf(
      mod.ProviderNotConfiguredError,
    );
    expect(h.ctorArgs).toHaveLength(0);

    process.env.GEMINI_API_KEY = FAKE_KEY;
    await mod.geminiFlyerProvider.extract(image, new AbortController().signal);
    expect(h.ctorArgs).toEqual([{ apiKey: FAKE_KEY }]);
  });
});
