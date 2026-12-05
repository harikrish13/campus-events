import { z } from "zod";

// AI flyer autofill output (FR-33, T-AI-02). The model's answer is UNTRUSTED data
// (CLAUDE.md rule 8): it is parsed with this schema and only ever used to pre-fill form
// fields a human reviews. Any violation rejects the WHOLE answer → manual entry.
// Missing fields are null (never guessed). Lengths match the event form / DB limits.

/** The seeded category names (migration 1). A unit test checks they match the migration. */
export const FLYER_CATEGORIES = ["Academic", "Career", "Tech", "Arts", "Sports", "Social", "Workshop", "Other"] as const;
export type FlyerCategory = (typeof FLYER_CATEGORIES)[number];

/** Field names returned by the endpoint, in form order. */
export const FLYER_FIELDS = ["title", "date", "startTime", "endTime", "location", "category", "description"] as const;
export type FlyerField = (typeof FLYER_FIELDS)[number];

const isRealDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

// "" from the model is treated like null (nothing to fill).
const blankToNull = (v: string | null) => (v === null || v.trim() === "" ? null : v.trim());
const text = (max: number) =>
  z.string().max(max).nullable().transform(blankToNull);
const pattern = (re: RegExp, extra?: (s: string) => boolean) =>
  z
    .string()
    .nullable()
    .transform(blankToNull)
    .refine((v) => v === null || (re.test(v) && (!extra || extra(v))), "Invalid format");

export const flyerExtractionSchema = z.strictObject({
  title: text(120),
  date: pattern(/^\d{4}-\d{2}-\d{2}$/, isRealDate),
  startTime: pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
  location: text(200), // goes into the Room note field (D-070)
  category: z.enum(FLYER_CATEGORIES).nullable(),
  description: text(2000), // bonus field, not scored in the evaluation
});

export type FlyerExtraction = z.output<typeof flyerExtractionSchema>;

/**
 * JSON Schema sent to the model as `responseJsonSchema` (structured output). Hand-written
 * in the subset Gemini supports (verified in the P027 spike); a unit test keeps it in sync
 * with the Zod schema above, which remains the real check.
 */
export const FLYER_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: ["string", "null"] },
    date: { type: ["string", "null"], description: "YYYY-MM-DD" },
    startTime: { type: ["string", "null"], description: "HH:MM, 24-hour" },
    endTime: { type: ["string", "null"], description: "HH:MM, 24-hour" },
    location: { type: ["string", "null"] },
    category: { type: ["string", "null"], enum: [...FLYER_CATEGORIES, null] },
    description: { type: ["string", "null"] },
  },
  required: [...FLYER_FIELDS],
  additionalProperties: false,
} as const;
