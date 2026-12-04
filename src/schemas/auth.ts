import { z } from "zod";

// Shared auth schemas (P019): used by the forms and re-checked in the Server
// Actions (NFR-03). Supabase Auth and the database repeat every rule; these
// exist for friendly, early messages.

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "That email is too long.")
  .pipe(z.email("Enter a valid email address."));

const newPassword = z
  .string()
  .min(8, "Use a password with at least 8 characters.")
  .max(72, "Use a password with at most 72 characters."); // Supabase Auth (bcrypt) limit

export const signUpSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Enter a display name.")
    .max(50, "Use at most 50 characters."),
  email,
  password: newPassword,
});

// No length rules on login: a hint like "8+ characters" would add nothing and
// errors here must stay generic (NFR-16).
export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password."),
});

export const emailOnlySchema = z.object({ email });

export const updatePasswordSchema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "The passwords don't match.", path: ["confirm"] });

export type SignUpInput = z.infer<typeof signUpSchema>;

/**
 * The domain part of what the user has typed, or null until it looks like a
 * domain. The live check sends only this — never the full address.
 */
export function emailDomain(value: string): string | null {
  const at = value.lastIndexOf("@");
  if (at < 1) return null;
  const domain = value.slice(at + 1).trim().toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : null;
}
