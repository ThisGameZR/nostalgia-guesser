"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api/client";

type Props = {
  next: string;
  isAnonymous: boolean;
  signedIn: boolean;
};

export function LoginForm({ next, isAnonymous, signedIn }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function sendMagicLink(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const response = await apiFetch("/auth/magic-link", {
      method: "POST",
      body: JSON.stringify({ email, next }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}) as { error?: string });
      setError(body.error ?? "Could not send that link.");
      return;
    }
    setStatus("sent");
  }

  function playAsGuest() {
    startTransition(async () => {
      const response = await apiFetch("/auth/guest", { method: "POST" });
      if (!response.ok) {
        setError("Could not start a guest session.");
        return;
      }
      router.push("/");
      router.refresh();
    });
  }

  if (status === "sent") {
    return (
      <div className="card glow-cyan animate-scale-in mt-8 p-6 text-sm">
        <p className="flex items-center gap-2 font-semibold text-cyan">
          <span className="animate-glow-pulse">&#9993;</span> Check your inbox
        </p>
        <p className="mt-2 text-muted">
          We sent a sign-in link to <span className="text-text">{email}</span>. It expires in an
          hour.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-6">
      <form onSubmit={sendMagicLink} className="card space-y-3 p-6">
        <label htmlFor="email" className="block text-sm font-medium">
          Email address
        </label>
        <input
          id="email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-xl border border-line bg-ink px-4 py-2.5 text-sm outline-none transition focus:border-brand focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-brand)_25%,transparent)]"
        />
        <Button type="submit" disabled={pending} className="w-full">
          {isAnonymous ? "Link this email" : "Email me a sign-in link"}
        </Button>
        <p className="text-xs text-muted">No password. We send a one-time link.</p>
      </form>

      {!signedIn && (
        <button
          type="button"
          onClick={playAsGuest}
          disabled={pending}
          className="w-full text-center text-sm text-muted underline-offset-4 transition hover:text-text hover:underline"
        >
          Skip for now and play as a guest
        </button>
      )}

      {error && <p className="text-sm text-bust">{error}</p>}
    </div>
  );
}
