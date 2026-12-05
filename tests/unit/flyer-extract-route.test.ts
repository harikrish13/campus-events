// T-AI-03 / T-AI-04 (route part) / US-15 AC5, AC6, AC8 · D-068, D-069.
// Calls the real route handler POST /api/flyer/extract directly. Only two things are
// replaced: the Supabase server client (session + quota RPC) and the Gemini module (by
// the test-only fake provider). No real AI call can happen in this suite.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeFlyerProvider, VALID_ANSWER } from "./helpers/fake-flyer-provider";

const h = vi.hoisted(() => ({
  provider: null as unknown as import("./helpers/fake-flyer-provider").FakeFlyerProvider,
  user: { id: "u-host" } as { id: string } | null,
  rpcError: null as { code: string; message: string } | null,
  rpc: undefined as unknown as ReturnType<typeof import("vitest").vi.fn>,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user }, error: null }) },
    rpc: h.rpc,
  }),
}));
vi.mock("@/lib/ai/gemini", () => ({
  geminiFlyerProvider: { extract: (img: never, sig: never) => h.provider.extract(img, sig) },
  ProviderNotConfiguredError: class ProviderNotConfiguredError extends Error {
    name = "ProviderNotConfiguredError";
  },
}));

import { POST } from "@/app/api/flyer/extract/route";
import { ProviderNotConfiguredError } from "@/lib/ai/gemini";
import { COULD_NOT_READ, EXTRACT_MESSAGES, EXTRACT_STATUS, EXTRACT_ERRORS } from "@/features/flyer-ai/messages";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (size = 64) => {
  const b = new Uint8Array(size);
  b.set(PNG_SIG);
  return b;
};
function request(file?: File | string) {
  const fd = new FormData();
  if (file !== undefined) fd.set("flyer", file);
  return new Request("http://localhost:3000/api/flyer/extract", { method: "POST", body: fd });
}
const pngFile = (bytes = png()) => new File([bytes], "flyer.png", { type: "image/png" });
async function call(file?: File | string) {
  const res = await POST(request(file));
  return { status: res.status, body: await res.json(), res };
}

let logs: unknown[][];
beforeEach(() => {
  h.provider = new FakeFlyerProvider();
  h.provider.behaviour = { kind: "answer", text: JSON.stringify(VALID_ANSWER) };
  h.user = { id: "u-host" };
  h.rpcError = null;
  h.rpc = vi.fn(async () => ({ data: null, error: h.rpcError }));
  logs = [];
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => void logs.push(args));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("POST /api/flyer/extract — success path", () => {
  it("returns the validated fields, after consuming one quota unit, with no-store", async () => {
    const { status, body, res } = await call(pngFile());
    expect(status).toBe(200);
    expect(body).toEqual({ fields: VALID_ANSWER });
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith("consume_extract_quota");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("FR-39: sends only the image to the provider (type from the file signature, exact bytes)", async () => {
    const bytes = png(128);
    bytes[100] = 42;
    await call(new File([bytes], "renamed.jpg", { type: "image/jpeg" })); // name/type lie; signature wins
    expect(h.provider.calls).toHaveLength(1);
    const { image } = h.provider.calls[0];
    expect(Object.keys(image).sort()).toEqual(["base64", "mimeType"]);
    expect(image.mimeType).toBe("image/png");
    expect(Buffer.from(image.base64, "base64")).toEqual(Buffer.from(bytes));
  });

  it("FR-33 / US-15 AC2, AC7: missing fields stay null; blank strings become null", async () => {
    h.provider.behaviour = {
      kind: "answer",
      text: JSON.stringify({ ...VALID_ANSWER, date: null, endTime: "", location: null }),
    };
    const { status, body } = await call(pngFile());
    expect(status).toBe(200);
    expect(body.fields).toMatchObject({ date: null, endTime: null, location: null, title: "Robot Build Night" });
  });
});

describe("file checks run before the quota (D-069, US-15 AC6)", () => {
  it("no file → invalid_file; nothing consumed, no AI call", async () => {
    const { status, body } = await call();
    expect([status, body.error]).toEqual([400, "invalid_file"]);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider.calls).toHaveLength(0);
  });

  it("a text field instead of a file → invalid_file", async () => {
    const { status, body } = await call("not a file");
    expect([status, body.error]).toEqual([400, "invalid_file"]);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("a non-image renamed to .png → invalid_file (magic bytes, not the name)", async () => {
    const fake = new File([new TextEncoder().encode("<svg onload=alert(1)>")], "flyer.png", { type: "image/png" });
    const { status, body } = await call(fake);
    expect([status, body.error]).toEqual([400, "invalid_file"]);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider.calls).toHaveLength(0);
  });

  it("an image over 4 MB → too_large, rejected before calling the AI or the quota (D-074)", async () => {
    const { status, body } = await call(pngFile(png(4 * 1024 * 1024 + 1)));
    expect([status, body.error]).toEqual([413, "too_large"]);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider.calls).toHaveLength(0);
  });

  it("exactly 4 MB is accepted", async () => {
    const { status } = await call(pngFile(png(4 * 1024 * 1024)));
    expect(status).toBe(200);
  });
});

describe("session and quota RPC (T-AI-04 route part, US-15 AC8)", () => {
  it("signed out → 401 signed_out; nothing consumed, no AI call", async () => {
    h.user = null;
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([401, "signed_out"]);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider.calls).toHaveLength(0);
  });

  it("RPC 42501 (student / suspended host) → 403 not_allowed; no AI call", async () => {
    h.rpcError = { code: "42501", message: "Autofill not available" };
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([403, "not_allowed"]);
    expect(h.provider.calls).toHaveLength(0);
  });

  it("RPC CP004 (21st today / global budget) → 429 limit; no AI call", async () => {
    h.rpcError = { code: "CP004", message: "Daily limit reached" };
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([429, "limit"]);
    expect(h.provider.calls).toHaveLength(0);
  });

  it("any other RPC error → 500 failed; no AI call; raw DB text never returned", async () => {
    h.rpcError = { code: "XX000", message: "internal detail" };
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([500, "failed"]);
    expect(JSON.stringify(body)).not.toContain("internal detail");
    expect(h.provider.calls).toHaveLength(0);
  });
});

describe("untrusted output → manual-entry fallback (T-AI-02 via the route, T-AI-03)", () => {
  const bad: [string, string][] = [
    ["not JSON", "Sure! The title is Robot Build Night"],
    ["empty answer", ""],
    ["a JSON array", "[]"],
    ["an extra key (e.g. a role)", JSON.stringify({ ...VALID_ANSWER, role: "admin" })],
    ["a missing key", JSON.stringify({ title: "x" })],
    ["an impossible date", JSON.stringify({ ...VALID_ANSWER, date: "2027-02-30" })],
    ["a 12-hour time", JSON.stringify({ ...VALID_ANSWER, startTime: "6:00 PM" })],
    ["a category outside the list", JSON.stringify({ ...VALID_ANSWER, category: "Party" })],
    ["a 121-character title", JSON.stringify({ ...VALID_ANSWER, title: "x".repeat(121) })],
    ["a number instead of text", JSON.stringify({ ...VALID_ANSWER, title: 7 })],
  ];
  it.each(bad)("%s → 502 unreadable", async (_label, text) => {
    h.provider.behaviour = { kind: "answer", text };
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([502, "unreadable"]);
    expect(body.fields).toBeUndefined();
  });

  it("provider error → 502 unreadable (provider text not returned)", async () => {
    h.provider.behaviour = { kind: "error", error: Object.assign(new Error("503 high demand secret-ish"), { status: 503 }) };
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([502, "unreadable"]);
    expect(JSON.stringify(body)).not.toContain("high demand");
  });

  it("provider not configured (no key) → 500 failed", async () => {
    h.provider.behaviour = { kind: "error", error: new ProviderNotConfiguredError() };
    const { status, body } = await call(pngFile());
    expect([status, body.error]).toEqual([500, "failed"]);
  });

  it("15 s timeout: the provider's signal aborts at 15 000 ms → 504 timeout", async () => {
    vi.useFakeTimers();
    h.provider.behaviour = { kind: "hang" };
    let settled = false;
    const pending = POST(request(pngFile())).then((r) => ((settled = true), r));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).toBe(false);
    expect(h.provider.calls[0].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const res = await pending;
    expect(h.provider.calls[0].signal.aborted).toBe(true);
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ error: "timeout" });
  });
});

describe("logging: only outcome + latency (FR-39)", () => {
  it("logs one line with outcome and latency, never the flyer content or model output", async () => {
    h.provider.behaviour = { kind: "answer", text: JSON.stringify({ ...VALID_ANSWER, title: "Very Distinctive Title 9431" }) };
    await call(pngFile());
    expect(logs).toHaveLength(1);
    const line = JSON.parse(String(logs[0][0]));
    expect(Object.keys(line).sort()).toEqual(["event", "latencyMs", "outcome"]);
    expect(line).toMatchObject({ event: "flyer_extract", outcome: "ok" });
    expect(JSON.stringify(logs)).not.toContain("Distinctive");
  });

  it("failures log only the error code", async () => {
    h.provider.behaviour = { kind: "error", error: new Error("provider said something private") };
    await call(pngFile());
    expect(logs).toHaveLength(1);
    expect(JSON.parse(String(logs[0][0]))).toMatchObject({ event: "flyer_extract", outcome: "unreadable" });
    expect(JSON.stringify(logs)).not.toContain("private");
  });
});

describe("error contract", () => {
  it("every error code has a status and a friendly message; AI failures share US-15 AC5's text", () => {
    for (const code of EXTRACT_ERRORS) {
      expect(EXTRACT_STATUS[code]).toBeGreaterThanOrEqual(400);
      expect(EXTRACT_MESSAGES[code].length).toBeGreaterThan(10);
    }
    expect(EXTRACT_MESSAGES.timeout).toBe(COULD_NOT_READ);
    expect(EXTRACT_MESSAGES.unreadable).toBe(COULD_NOT_READ);
    expect(COULD_NOT_READ).toBe("Couldn't read the flyer — please fill in manually.");
  });
});
