"use client";

import { Button } from "@/components/ui/button";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mx-auto mt-16 max-w-lg p-8 text-center" role="alert">
      <h1 className="text-3xl font-semibold">This frame did not develop.</h1>
      <p className="mt-3 text-sm text-muted">
        Something went wrong on our side, and the game could not load this page. Your streak and
        scores are safe.
      </p>
      <Button onClick={reset} className="mt-6">
        Try again
      </Button>
    </div>
  );
}
