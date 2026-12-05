"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field, FormAlert } from "@/features/auth/components/field";
import { TextareaField } from "@/features/hosts/components/textarea-field";
import type { FormKey } from "@/features/flyer-ai/autofill";
import { AiBadge, FlyerAutofill } from "@/features/flyer-ai/components/flyer-autofill";
import { PinPicker } from "@/features/maps/components/pin-picker";
import { EVENT_TYPE_LABELS, EVENT_TYPES, VISIBILITIES, VISIBILITY_LABELS, type EventType } from "@/schemas/event";
import { createEvent, updateEvent, type EventFormState } from "../actions";
import type { EventFormContext } from "../queries";
import { FlyerImage } from "./flyer-image";

// Create / edit event form (ui-design §4.4, FR-09/10/13). On create, AI flyer autofill
// (FR-32–34, P027) sits above the fields: AI-filled fields show "✨ AI" until edited, a
// summary counts them, and Publish stays disabled until the host ticks "I have reviewed
// the AI-filled details" (§10.1 change 3). Autofill never submits; Publish goes through
// the normal Server Action + database validation.

export type EventFormInitial = {
  title: string;
  description: string;
  categoryId: string;
  date: string;
  startTime: string;
  endTime: string;
  eventType: EventType;
  lat: number | null;
  lng: number | null;
  roomNote: string;
  meetingUrl: string;
  visibility: string;
};

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

function RadioGroup({ legend, name, options, value, onChange, errors }: {
  legend: string;
  name: string;
  options: { value: string; label: string }[];
  value: string;
  onChange?: (v: string) => void;
  errors?: string[];
}) {
  const errorId = errors?.length ? `${name}-error` : undefined;
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={errorId}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 has-checked:border-primary has-checked:bg-primary/5">
            <input type="radio" name={name} value={o.value} checked={value === o.value}
              onChange={() => onChange?.(o.value)} className="size-4 accent-primary" />
            {o.label}
          </label>
        ))}
      </div>
      {errorId && <p id={errorId} className="text-sm text-destructive">{errors!.join(" ")}</p>}
    </fieldset>
  );
}

export function EventForm({
  mode,
  context,
  initial,
  eventId,
  currentFlyerUrl,
}: {
  mode: "create" | "edit";
  context: EventFormContext;
  initial?: EventFormInitial;
  eventId?: string;
  currentFlyerUrl?: string | null;
}) {
  const [state, formAction, pending] = useActionState<EventFormState, FormData>(
    mode === "create" ? createEvent : updateEvent,
    {},
  );
  const v = state.values;
  const [eventType, setEventType] = useState<EventType>((v?.eventType as EventType) || initial?.eventType || "in_person");
  const [visibility, setVisibility] = useState(v?.visibility || initial?.visibility || "campus_only");
  const fe = state.fieldErrors ?? {};
  const pinInitial =
    v?.lat && v?.lng ? { lat: Number(v.lat), lng: Number(v.lng) }
    : initial?.lat != null && initial?.lng != null ? { lat: initial.lat, lng: initial.lng } : null;
  const physical = eventType !== "online";
  const online = eventType !== "in_person";

  // AI autofill state (create only): fields still marked ✨, every field AI ever filled,
  // and the host's review confirmation.
  const [aiMarked, setAiMarked] = useState<ReadonlySet<string>>(new Set());
  const [aiFilled, setAiFilled] = useState<ReadonlySet<string>>(new Set());
  const [reviewed, setReviewed] = useState(false);
  const needsReview = mode === "create" && aiFilled.size > 0;
  const badge = (name: FormKey) => (aiMarked.has(name) ? <AiBadge /> : null);

  function onAutofilled(keys: FormKey[]) {
    if (keys.length === 0) return;
    setAiMarked((m) => new Set([...m, ...keys]));
    setAiFilled((f) => new Set([...f, ...keys]));
    setReviewed(false); // new AI values need a fresh review
  }
  // Editing a field removes its ✨ marker (the value is now the host's).
  function onInput(e: React.FormEvent<HTMLFormElement>) {
    const name = (e.target as HTMLInputElement).name;
    if (name && aiMarked.has(name)) {
      setAiMarked((m) => {
        const next = new Set(m);
        next.delete(name);
        return next;
      });
    }
  }

  return (
    <form action={formAction} onInput={onInput} className="flex flex-col gap-6" noValidate>
      {mode === "create" && <FlyerAutofill categories={context.categories} onFilled={onAutofilled} />}
      {/* aria-live region: the server's answer and validation summary are announced (ui-design §7) */}
      <div aria-live="assertive">
        <FormAlert>{state.error ?? (Object.keys(fe).length ? "Please fix the highlighted fields." : undefined)}</FormAlert>
      </div>
      {eventId && <input type="hidden" name="id" value={eventId} />}

      <Field id="title" name="title" label="Title" required maxLength={120} badge={badge("title")}
        defaultValue={v?.title ?? initial?.title} errors={fe.title} />

      <div className="flex flex-col gap-2">
        <Label htmlFor="categoryId">Category{badge("categoryId")}</Label>
        <select id="categoryId" name="categoryId" required className={selectClass}
          defaultValue={v?.categoryId ?? initial?.categoryId ?? ""}
          aria-invalid={fe.categoryId ? true : undefined} aria-describedby={fe.categoryId ? "categoryId-error" : undefined}>
          <option value="" disabled>Choose a category</option>
          {context.categories.map((c) => (
            <option key={c.id} value={String(c.id)}>{c.name}</option>
          ))}
        </select>
        {fe.categoryId && <p id="categoryId-error" className="text-sm text-destructive">{fe.categoryId.join(" ")}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="date" name="date" type="date" label="Date" required badge={badge("date")}
          defaultValue={v?.date ?? initial?.date} errors={fe.date} />
        <Field id="startTime" name="startTime" type="time" label="Start time" required badge={badge("startTime")}
          defaultValue={v?.startTime ?? initial?.startTime} errors={fe.startTime} />
        <Field id="endTime" name="endTime" type="time" label="End time" required badge={badge("endTime")}
          defaultValue={v?.endTime ?? initial?.endTime} errors={fe.endTime} />
      </div>
      <p className="-mt-4 text-sm text-muted-foreground">Times are in {context.universityName} time ({context.timeZone}).</p>

      <RadioGroup legend="Event type" name="eventType" value={eventType}
        onChange={(t) => setEventType(t as EventType)} errors={fe.eventType}
        options={EVENT_TYPES.map((t) => ({ value: t, label: EVENT_TYPE_LABELS[t] }))} />

      {physical && (
        <>
          <PinPicker area={context.area} center={context.center} initial={pinInitial}
            errorId={fe.location ? "location-error" : undefined} invalid={!!fe.location} />
          {fe.location && <p id="location-error" className="-mt-4 text-sm text-destructive">{fe.location.join(" ")}</p>}
          <Field id="roomNote" name="roomNote" label="Room note" maxLength={200} placeholder="e.g. Student Union, Room 340"
            badge={badge("roomNote")}
            hint="Building, floor or room — directions go to the pin." defaultValue={v?.roomNote ?? initial?.roomNote}
            errors={fe.roomNote} />
        </>
      )}
      {online && (
        <Field id="meetingUrl" name="meetingUrl" type="url" inputMode="url" label="Meeting link" maxLength={500}
          placeholder="https://…" hint="A full https:// link." defaultValue={v?.meetingUrl ?? initial?.meetingUrl}
          errors={fe.meetingUrl} />
      )}

      <RadioGroup legend="Visibility" name="visibility" value={visibility} onChange={setVisibility} errors={fe.visibility}
        options={VISIBILITIES.map((x) => ({ value: x, label: VISIBILITY_LABELS[x] }))} />

      <TextareaField id="description" name="description" label="Description" maxLength={2000} badge={badge("description")}
        defaultValue={v?.description ?? initial?.description} errors={fe.description} />

      <div className="flex flex-col gap-2">
        {currentFlyerUrl && <FlyerImage src={currentFlyerUrl} alt={`${initial?.title ?? "Event"} flyer`} />}
        <Field id="flyer" name="flyer" type="file" accept="image/jpeg,image/png,image/webp"
          label={currentFlyerUrl ? "Replace flyer image" : "Flyer image"}
          hint="Optional · JPG, PNG or WebP · max 4 MB" errors={fe.flyer} className="h-auto py-2" />
      </div>

      {needsReview && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <p className="text-sm font-medium">
            <span aria-hidden="true">✨ </span>
            {aiFilled.size} {aiFilled.size === 1 ? "field was" : "fields were"} filled by AI
          </p>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-base">
            <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)}
              aria-describedby="ai-review-hint" className="size-5 accent-primary" />
            I have reviewed the AI-filled details
          </label>
          {!reviewed && (
            <p id="ai-review-hint" className="text-sm text-muted-foreground">Tick the box to enable Publish.</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11 px-6 text-base" disabled={pending || (needsReview && !reviewed)}>
          {pending ? "Saving…" : mode === "create" ? "Publish" : "Save changes"}
        </Button>
        <Link href="/host/events"
          className="inline-flex min-h-11 items-center rounded-lg px-4 text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {mode === "create" ? "Cancel" : "Back to My events"}
        </Link>
      </div>
    </form>
  );
}
