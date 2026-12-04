import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordReset } from "@/features/auth/actions";
import { EmailLinkForm } from "@/features/auth/components/email-link-form";

export const metadata: Metadata = { title: "Reset password · CampusPulse" };

// Password reset request (FR-04). Same answer whether or not the account exists (NFR-16).
export default function ResetPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">Reset your password</h1>
      <p className="mb-6 text-sm text-muted-foreground">We&apos;ll email you a link to choose a new password.</p>
      <EmailLinkForm action={requestPasswordReset} submitLabel="Send reset link" />
      <Link href="/login" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
        Back to log in
      </Link>
    </>
  );
}
