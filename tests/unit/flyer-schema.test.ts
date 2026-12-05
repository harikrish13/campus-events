// T-AI-02: the model-output schema rejects malformed, wrong-type and over-length output;
// the JSON schema sent to the model stays in sync with it; categories match the DB seed.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FLYER_CATEGORIES,
  FLYER_FIELDS,
  FLYER_RESPONSE_JSON_SCHEMA,
  flyerExtractionSchema,
} from "@/schemas/flyer-extraction";

const ok = {
  title: "Robot Build Night",
  date: "2027-01-21",
  startTime: "18:00",
  endTime: "20:30",
  location: "Innovation Hall, Room 214",
  category: "Tech",
  description: "Bring a laptop.",
};
const parse = (v: unknown) => flyerExtractionSchema.safeParse(v);

describe("flyerExtractionSchema (T-AI-02)", () => {
  it("accepts a complete answer and an all-null answer", () => {
    expect(parse(ok).success).toBe(true);
    const nulls = Object.fromEntries(FLYER_FIELDS.map((f) => [f, null]));
    expect(parse(nulls)).toMatchObject({ success: true, data: nulls });
  });

  it("turns blank strings into null and trims text", () => {
    const r = parse({ ...ok, title: "  Robot Build Night  ", location: "   ", description: "" });
    expect(r.success && r.data).toMatchObject({ title: "Robot Build Night", location: null, description: null });
  });

  it.each([
    ["extra key", { ...ok, isAdmin: true }],
    ["missing key", { title: "x" }],
    ["array", [ok]],
    ["string", "{}"],
    ["null", null],
    ["title too long (121)", { ...ok, title: "x".repeat(121) }],
    ["location too long (201)", { ...ok, location: "x".repeat(201) }],
    ["description too long (2001)", { ...ok, description: "x".repeat(2001) }],
    ["date not ISO", { ...ok, date: "21/01/2027" }],
    ["impossible date", { ...ok, date: "2027-02-30" }],
    ["date with time", { ...ok, date: "2027-01-21T18:00" }],
    ["24:00", { ...ok, startTime: "24:00" }],
    ["12-hour time", { ...ok, endTime: "8:30 PM" }],
    ["seconds", { ...ok, startTime: "18:00:00" }],
    ["unknown category", { ...ok, category: "Party" }],
    ["lower-case category", { ...ok, category: "tech" }],
    ["number title", { ...ok, title: 5 }],
    ["object location", { ...ok, location: { text: "x" } }],
  ])("rejects %s", (_l, v) => {
    expect(parse(v).success).toBe(false);
  });
});

describe("structured-output JSON schema", () => {
  it("has exactly the Zod fields, all required, no extra properties", () => {
    expect(Object.keys(FLYER_RESPONSE_JSON_SCHEMA.properties).sort()).toEqual([...FLYER_FIELDS].sort());
    expect([...FLYER_RESPONSE_JSON_SCHEMA.required].sort()).toEqual([...FLYER_FIELDS].sort());
    expect(FLYER_RESPONSE_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(FLYER_RESPONSE_JSON_SCHEMA.properties.category.enum).toEqual([...FLYER_CATEGORIES, null]);
  });

  it("categories equal the names seeded by migration 1", () => {
    const sql = readFileSync("supabase/migrations/20261203061930_init_schema.sql", "utf8");
    const m = sql.match(/insert into public\.categories \(name\) values\s*([^;]+);/);
    expect(m).not.toBeNull();
    const seeded = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    expect(seeded).toEqual([...FLYER_CATEGORIES]);
  });
});
