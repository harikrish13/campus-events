import { z } from "zod";

// FR-19 / FR-40: comment text is 1–500 characters of plain text. The database repeats the
// rule (CHECK on length and on "not only whitespace") and adds the word filter (FR-24).
export const commentBodySchema = z
  .string()
  .trim()
  .min(1, "Write something first.")
  .max(500, "Use at most 500 characters.");
