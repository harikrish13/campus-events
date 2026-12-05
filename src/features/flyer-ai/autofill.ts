import type { FlyerExtraction } from "@/schemas/flyer-extraction";

// Which form fields autofill may fill (FR-34, ui-design §4.4): ONLY fields that are empty
// right now, so nothing the host typed is ever overwritten (FR-39). Pure function; the
// upload component applies the result to the form and marks those fields "✨ AI".

/** Current form values by input name. A missing key = that field isn't on the form. */
export type FormSnapshot = {
  title?: string;
  categoryId?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  roomNote?: string; // only shown for in-person / hybrid events
  description?: string;
};
export type FormKey = keyof FormSnapshot;

export const AUTOFILL_LABELS: Record<FormKey, string> = {
  title: "Title",
  categoryId: "Category",
  date: "Date",
  startTime: "Start time",
  endTime: "End time",
  roomNote: "Room note",
  description: "Description",
};

export function planAutofill(
  current: FormSnapshot,
  ai: FlyerExtraction,
  categories: { id: number; name: string }[],
): Partial<Record<FormKey, string>> {
  const categoryId = ai.category ? categories.find((c) => c.name === ai.category)?.id : undefined;
  const proposed: Partial<Record<FormKey, string | null | undefined>> = {
    title: ai.title,
    categoryId: categoryId === undefined ? null : String(categoryId),
    date: ai.date,
    startTime: ai.startTime,
    endTime: ai.endTime,
    roomNote: ai.location, // D-070: the pin stays manual; no geocoding
    description: ai.description,
  };

  const fills: Partial<Record<FormKey, string>> = {};
  for (const key of Object.keys(proposed) as FormKey[]) {
    const value = proposed[key];
    const now = current[key];
    if (value == null || value === "") continue; // missing stays empty (FR-33)
    if (now === undefined) continue; // field not on the form
    if (now.trim() !== "") continue; // host already typed something
    fills[key] = value;
  }
  return fills;
}
