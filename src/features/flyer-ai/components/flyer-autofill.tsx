"use client";

import { Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { AUTOFILL_LABELS, planAutofill, type FormKey, type FormSnapshot } from "../autofill";
import { requestAutofill } from "../client";
import { AI_DISCLOSURE } from "../messages";

// "✨ Autofill from a flyer" box at the top of the create-event form (ui-design §4.4,
// FR-32–34, FR-39). It lives INSIDE the event <form>, reads and writes that form's inputs
// by name, fills only empty fields, and reports which ones it filled. Its own file input
// has no name, so the image is never submitted with the event (the flyer field is separate).
// Results and errors are announced in a polite live region (ui-design §7, §10.1 change 4).

const FIELD_NAMES: FormKey[] = ["title", "categoryId", "date", "startTime", "endTime", "roomNote", "description"];

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export function FlyerAutofill({
  categories,
  onFilled,
}: {
  categories: { id: number; name: string }[];
  onFilled: (keys: FormKey[]) => void;
}) {
  const inputId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const form = e.target.form;
    if (!file || !form) return;
    setBusy(true);
    setStatus({ tone: "info", text: "Reading the flyer…" });

    const result = await requestAutofill(file);
    setBusy(false);
    e.target.value = ""; // allow choosing the same file again
    if (!result.ok) {
      // Nothing on the form is touched (FR-39: typed values are kept).
      setStatus({ tone: "error", text: result.message });
      return;
    }

    const element = (name: FormKey) => form.elements.namedItem(name) as Field | null;
    const snapshot: FormSnapshot = {};
    for (const name of FIELD_NAMES) {
      const el = element(name);
      if (el) snapshot[name] = el.value;
    }
    const fills = planAutofill(snapshot, result.fields, categories);
    const keys = Object.keys(fills) as FormKey[];
    for (const key of keys) {
      const el = element(key);
      if (el) el.value = fills[key]!;
    }
    onFilled(keys);
    setStatus(
      keys.length === 0
        ? { tone: "info", text: "No fields were filled: the flyer had nothing new for the empty fields. Please fill them in manually." }
        : {
            tone: "info",
            text: `${keys.length} ${keys.length === 1 ? "field was" : "fields were"} filled by AI: ${keys
              .map((k) => AUTOFILL_LABELS[k])
              .join(", ")}. Check them before publishing — anything missing stays empty.`,
          },
    );
  }

  return (
    <section aria-labelledby={`${inputId}-heading`} className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <h2 id={`${inputId}-heading`} className="flex items-center gap-2 text-base font-semibold">
        <Sparkles className="size-4" aria-hidden="true" /> Autofill from a flyer
      </h2>
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          Choose a flyer to read
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={onChange}
          aria-describedby={hintId}
          className="min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
        />
        <div id={hintId} className="flex flex-col gap-1 text-sm text-muted-foreground">
          <p>JPG, PNG or WebP · max 4 MB. Only empty fields are filled, and you review everything before publishing.</p>
          <p>{AI_DISCLOSURE}</p>
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {status && (
          <p
            className={
              status.tone === "error"
                ? "rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                : "rounded-lg border border-border bg-background px-3 py-2 text-sm"
            }
          >
            {status.text}
          </p>
        )}
      </div>
    </section>
  );
}

/** "✨ AI" marker shown inside a field's label until the host edits that field. */
export function AiBadge() {
  return (
    <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      <span aria-hidden="true">✨ AI</span>
      <span className="sr-only">(filled by AI)</span>
    </span>
  );
}
