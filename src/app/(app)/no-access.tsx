// Shown when the session is valid but RLS returns no profile — e.g. the account's
// email domain no longer maps to its university (FR-03 re-validation). Reveals
// nothing beyond "no access".
export function NoAccess() {
  return (
    <section role="alert" className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">No access right now</h1>
      <p className="text-muted-foreground">
        Your account can&apos;t use CampusPulse at the moment. Make sure you signed up with your current university
        email.
      </p>
    </section>
  );
}
