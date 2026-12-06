// Shown when the session is valid but RLS returns no profile — e.g. the account's
// email domain no longer maps to its university (FR-03 re-validation). Reveals
// nothing beyond "no access".
export function NoAccess() {
  return (
    <section role="alert" className="mx-auto flex w-full max-w-3xl flex-col gap-2">
      <h1 className="text-3xl font-extrabold tracking-tight">No access right now</h1>
      <p className="text-muted-foreground">
        Your account can&apos;t use CampusPulse at the moment. Make sure you signed up with your current university
        email.
      </p>
    </section>
  );
}
