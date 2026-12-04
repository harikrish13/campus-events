"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormAlert } from "@/features/auth/components/field";
import { submitApplication, type HostFormState } from "../actions";
import type { MyApplication } from "../queries";
import { TextareaField } from "./textarea-field";

const linkClass = "inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline";

/** Status card (ui-design §4.5): Pending / Approved / Rejected with reason + Apply again. */
function StatusCard({ app, onApplyAgain }: { app: MyApplication; onApplyAgain: () => void }) {
  return (
    <div role="status" className="flex flex-col gap-2 rounded-xl border p-4">
      <p className="text-sm text-muted-foreground">Your application for {app.orgName}</p>
      {app.status === "pending" && (
        <p>
          <strong>Pending</strong> — a moderator from your university will review it.
        </p>
      )}
      {app.status === "approved" && (
        <>
          <p>
            <strong>Approved</strong> — you can now create events.
          </p>
          <Link href="/host/events" className={linkClass}>
            Go to My events
          </Link>
        </>
      )}
      {app.status === "rejected" && (
        <>
          <p>
            <strong>Rejected</strong>
          </p>
          {app.reason && <p className="whitespace-pre-wrap">Reason: {app.reason}</p>}
          <Button type="button" variant="outline" className="h-11 self-start px-4 text-base" onClick={onApplyAgain}>
            Apply again
          </Button>
        </>
      )}
    </div>
  );
}

function ApplyForm() {
  const [state, formAction, pending] = useActionState<HostFormState, FormData>(submitApplication, {});
  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormAlert>{state.error}</FormAlert>
      <Field id="orgName" name="orgName" label="Organization name" required maxLength={200}
        defaultValue={state.values?.orgName} errors={state.fieldErrors?.orgName} />
      <Field id="orgRole" name="orgRole" label="Your role" required maxLength={200} placeholder="e.g. President"
        defaultValue={state.values?.orgRole} errors={state.fieldErrors?.orgRole} />
      <TextareaField id="description" name="description" label="Description" required maxLength={2000}
        hint="What does your organization do, and what events would you post?"
        defaultValue={state.values?.description} errors={state.fieldErrors?.description} />
      <Field id="proofUrl" name="proofUrl" type="url" label="Proof link" required maxLength={500} inputMode="url"
        placeholder="https://…" hint="An https:// link that shows you're part of the organization (e.g. its club page)."
        defaultValue={state.values?.proofUrl} errors={state.fieldErrors?.proofUrl} />
      <Button type="submit" className="h-11 text-base" disabled={pending}>
        {pending ? "Submitting…" : "Submit application"}
      </Button>
    </form>
  );
}

/** /host/apply body: the form, or the latest application's status card. */
export function ApplySection({ latest, isHost }: { latest: MyApplication | null; isHost: boolean }) {
  const [applyAgain, setApplyAgain] = useState(false);

  if (isHost && (!latest || latest.status !== "approved")) {
    return (
      <div role="status" className="rounded-xl border p-4">
        <p>
          <strong>Approved</strong> — you&apos;re already a host.
        </p>
        <Link href="/host/events" className={linkClass}>
          Go to My events
        </Link>
      </div>
    );
  }
  if (latest && !(latest.status === "rejected" && applyAgain)) {
    return <StatusCard app={latest} onApplyAgain={() => setApplyAgain(true)} />;
  }
  return <ApplyForm />;
}
