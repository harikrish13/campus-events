import type { Metadata } from "next";
import Link from "next/link";
import { resendConfirmation } from "@/features/auth/actions";
import { EmailLinkForm } from "@/features/auth/components/email-link-form";
import { FormAlert } from "@/features/auth/components/field";
import { AUTH_MESSAGES } from "@/features/auth/messages";

export const metadata: Metadata = { title: "Check your email · CampusPulse" };

// "Check your email" (FR-02). The address is never put in the URL; to resend,
// the user types it again and gets the same neutral answer either way (NFR-16).
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">Check your email</h1>
      {error === "link" ? (
        <div className="mb-4">
          <FormAlert>{AUTH_MESSAGES.linkInvalid}</FormAlert>
        </div>
      ) : (
        <p className="mb-6 text-sm text-muted-foreground">
          We sent a confirmation link to your university email. Open it to finish signing up.
        </p>
      )}
      <h2 className="mb-3 text-base font-medium">Didn&apos;t get it?</h2>
      <EmailLinkForm action={resendConfirmation} submitLabel="Send a new link" />
      <Link href="/login" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
        Back to log in
      </Link>
    </>
  );
}
