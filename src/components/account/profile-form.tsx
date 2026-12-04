"use client";

import { useActionState } from "react";
import { updateProfile, type ActionResult } from "@/app/account/actions";
import { Button } from "@/components/ui/button";

export function ProfileForm({
  displayName,
  username,
}: {
  displayName: string;
  username: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    updateProfile,
    null,
  );

  return (
    <form action={formAction} className="card space-y-4 p-5">
      <h2 className="font-display font-semibold">Profile</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Display name</span>
          <input
            name="display_name"
            defaultValue={displayName}
            maxLength={24}
            required
            className="w-full rounded-md border border-line bg-ink px-4 py-2.5 text-sm outline-none transition focus:border-amber"
          />
          <span className="mt-1 block text-xs text-muted">Shown on the leaderboard.</span>
        </label>

        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Username</span>
          <input
            name="username"
            defaultValue={username}
            maxLength={20}
            required
            className="w-full rounded-md border border-line bg-ink px-4 py-2.5 text-sm outline-none transition focus:border-amber"
          />
          <span className="mt-1 block text-xs text-muted">Letters, numbers, underscores.</span>
        </label>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save profile"}
        </Button>
        {state?.message && (
          <p className={`text-sm ${state.ok ? "text-hit" : "text-bust"}`}>{state.message}</p>
        )}
      </div>
    </form>
  );
}
