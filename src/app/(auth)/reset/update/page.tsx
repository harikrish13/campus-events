import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UpdatePasswordForm } from "@/features/auth/components/update-password-form";
import { getCurrentUser } from "@/features/auth/queries";

export const metadata: Metadata = { title: "Choose a new password · CampusPulse" };

// Reached from the reset email via /auth/confirm, which creates a recovery session.
// Not a public path: the proxy and this check both require that session.
export default async function UpdatePasswordPage() {
  if (!(await getCurrentUser())) redirect("/login");
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <UpdatePasswordForm />
    </>
  );
}
