// Placeholder landing page (P012 scaffolding). Replaced by the authenticated
// Home feed under (app)/ in a later task; reads no data.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">CampusPulse</h1>
      <p className="max-w-md text-muted-foreground">
        Campus events for verified university students. Coming soon.
      </p>
    </main>
  );
}
