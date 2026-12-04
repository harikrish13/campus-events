// Loading state for signed-in pages (NFR-06): skeleton shaped like the content.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-3">
      <div className="h-8 w-2/3 animate-pulse rounded-lg bg-muted" />
      <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
    </div>
  );
}
