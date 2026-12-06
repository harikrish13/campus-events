"use client";

import { Button } from "@/components/ui/button";

// Error state for signed-in pages (NFR-06): short message + retry. Never shows the raw error.
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section role="alert" className="mx-auto flex w-full max-w-3xl flex-col items-start gap-3">
      <h1 className="text-3xl font-extrabold tracking-tight">Something went wrong</h1>
      <p className="text-muted-foreground">Please try again.</p>
      <Button onClick={reset} className="h-11 px-4 text-base">
        Try again
      </Button>
    </section>
  );
}
