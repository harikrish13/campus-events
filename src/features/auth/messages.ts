// Every user-facing auth message, in one place (P019). Messages never reveal
// whether an account exists (NFR-16) and never echo raw Supabase/database errors.

/**
 * The ONLY place in app code that names a university's email domains (NFR-13).
 * Which domains are allowed is decided by the database (university_domains);
 * adding a university needs no code change — update this example text only if
 * the hint shown to users should change.
 */
export const UNIVERSITY_DOMAIN_HINT = "for UNC Charlotte: @charlotte.edu or @uncc.edu";

export const AUTH_MESSAGES = {
  domainNotAllowed: `Use your university email (${UNIVERSITY_DOMAIN_HINT}).`,
  invalidCredentials: "Email or password is incorrect.",
  emailNotConfirmed: "Please verify your email first. We can send you a new link.",
  emailSent: "If an account exists for that email, we've sent you a link.",
  weakPassword: "Use a password with at least 8 characters.",
  samePassword: "Choose a password you haven't used for this account.",
  rateLimited: "Too many attempts. Please wait a moment and try again.",
  linkInvalid: "That link is invalid or has expired. Request a new one below.",
  generic: "Something went wrong. Please try again.",
} as const;
