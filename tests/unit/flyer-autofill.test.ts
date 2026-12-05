// FR-34 / FR-39 / T-AI-03 (client part): autofill fills ONLY empty fields and never
// touches what the host typed; any failure returns a message and no fields.
import { describe, expect, it, vi } from "vitest";
import { planAutofill, type FormSnapshot } from "@/features/flyer-ai/autofill";
import { requestAutofill } from "@/features/flyer-ai/client";
import { COULD_NOT_READ, EXTRACT_MESSAGES } from "@/features/flyer-ai/messages";
import type { FlyerExtraction } from "@/schemas/flyer-extraction";

const categories = [
  { id: 1, name: "Academic" },
  { id: 3, name: "Tech" },
  { id: 4, name: "Arts" },
];
const empty: FormSnapshot = { title: "", categoryId: "", date: "", startTime: "", endTime: "", roomNote: "", description: "" };
const ai: FlyerExtraction = {
  title: "Robot Build Night",
  date: "2027-01-21",
  startTime: "18:00",
  endTime: "20:30",
  location: "Innovation Hall, Room 214",
  category: "Tech",
  description: "Bring a laptop.",
};

describe("planAutofill", () => {
  it("fills every empty field, mapping category name → id and location → Room note (D-070)", () => {
    expect(planAutofill(empty, ai, categories)).toEqual({
      title: "Robot Build Night",
      categoryId: "3",
      date: "2027-01-21",
      startTime: "18:00",
      endTime: "20:30",
      roomNote: "Innovation Hall, Room 214",
      description: "Bring a laptop.",
    });
  });

  it("FR-39: keeps everything the host already typed (only empty fields are filled)", () => {
    const typed = { ...empty, title: "My own title", startTime: "17:00", categoryId: "1" };
    const fills = planAutofill(typed, ai, categories);
    expect(fills).not.toHaveProperty("title");
    expect(fills).not.toHaveProperty("startTime");
    expect(fills).not.toHaveProperty("categoryId");
    expect(Object.keys(fills).sort()).toEqual(["date", "description", "endTime", "roomNote"]);
  });

  it("treats whitespace-only fields as empty", () => {
    expect(planAutofill({ ...empty, title: "   " }, ai, categories)).toHaveProperty("title", "Robot Build Night");
  });

  it("FR-33: null fields are never filled (missing stays empty)", () => {
    const fills = planAutofill(empty, { ...ai, date: null, endTime: null, location: null, category: null }, categories);
    expect(Object.keys(fills).sort()).toEqual(["description", "startTime", "title"]);
  });

  it("skips Room note when the form has no such field (online event) and unknown categories", () => {
    const { roomNote: _omit, ...online } = empty;
    void _omit;
    const fills = planAutofill(online, { ...ai, category: "Other" }, categories);
    expect(fills).not.toHaveProperty("roomNote");
    expect(fills).not.toHaveProperty("categoryId");
  });
});

describe("requestAutofill (T-AI-03 client part)", () => {
  const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "f.png", { type: "image/png" });
  const json = (status: number, body: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

  it("posts the file as multipart field 'flyer' and returns the fields", async () => {
    const fetchFn = json(200, { fields: ai });
    expect(await requestAutofill(file, fetchFn)).toEqual({ ok: true, fields: ai });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/flyer/extract");
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("flyer")).toBeInstanceOf(File);
  });

  it.each([
    ["timeout", 504, { error: "timeout" }, COULD_NOT_READ],
    ["provider/invalid output", 502, { error: "unreadable" }, COULD_NOT_READ],
    ["limit", 429, { error: "limit" }, EXTRACT_MESSAGES.limit],
    ["not allowed", 403, { error: "not_allowed" }, EXTRACT_MESSAGES.not_allowed],
    ["unknown error code", 500, { error: "weird" }, COULD_NOT_READ],
    ["200 with a malformed body", 200, { fields: { title: 1 } }, COULD_NOT_READ],
  ])("%s → message, no fields", async (_l, status, body, message) => {
    expect(await requestAutofill(file, json(status, body))).toEqual({ ok: false, message });
  });

  it("a network failure or non-JSON answer → manual-entry message", async () => {
    expect(await requestAutofill(file, vi.fn(async () => Promise.reject(new TypeError("offline"))))).toEqual({
      ok: false,
      message: COULD_NOT_READ,
    });
    expect(await requestAutofill(file, vi.fn(async () => new Response("<html>", { status: 502 })))).toEqual({
      ok: false,
      message: COULD_NOT_READ,
    });
  });

  it("rejects an oversized or non-image file before uploading", async () => {
    const fetchFn = json(200, { fields: ai });
    const big = new File([new Uint8Array(4 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }); // D-074
    expect(await requestAutofill(big, fetchFn)).toEqual({ ok: false, message: EXTRACT_MESSAGES.too_large });
    const pdf = new File(["%PDF"], "x.pdf", { type: "application/pdf" });
    expect(await requestAutofill(pdf, fetchFn)).toEqual({ ok: false, message: EXTRACT_MESSAGES.invalid_file });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
