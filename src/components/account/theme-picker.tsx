"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setTheme } from "@/app/account/actions";
import { startCheckout } from "@/lib/stripe/checkout";
import { THEMES, type ThemeId } from "@/lib/themes";

const SWATCHES: Record<ThemeId, string[]> = {
  default: ["#0a0912", "#ff3d81", "#34e0d8"],
  synthwave: ["#12002b", "#ff2e97", "#00e5ff"],
  crt: ["#0b0f0b", "#4ade80", "#fde047"],
};

export function ThemePicker({ current, unlocked }: { current: string; unlocked: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function choose(theme: ThemeId, locked: boolean) {
    setError(null);

    if (locked && !unlocked) {
      startCheckout({ sku: "theme_pack" }).catch((cause: Error) => setError(cause.message));
      return;
    }

    startTransition(async () => {
      const result = await setTheme(theme);
      if (!result.ok) setError(result.message ?? "Could not change theme.");
      else router.refresh();
    });
  }

  return (
    <section className="card space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display font-semibold">Theme</h2>
        {!unlocked && (
          <span className="rounded bg-amber/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber">
            Pack $1.99
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {THEMES.map((theme) => {
          const locked = theme.locked && !unlocked;
          const active = theme.id === current;

          return (
            <button
              key={theme.id}
              type="button"
              disabled={pending}
              onClick={() => choose(theme.id, theme.locked)}
              className={`rounded-xl border p-4 text-left transition-all duration-200 ${
                active
                  ? "border-brand bg-brand/5 shadow-[0_0_20px_-8px_var(--color-brand)]"
                  : "border-line hover:border-brand/50 hover:-translate-y-0.5"
              }`}
            >
              <span className="flex gap-1.5">
                {SWATCHES[theme.id].map((colour) => (
                  <span
                    key={colour}
                    className="h-5 w-5 rounded-full border border-white/10 transition-transform"
                    style={{ background: colour, boxShadow: `0 0 8px 0 ${colour}88` }}
                  />
                ))}
              </span>
              <span className="mt-3 block text-sm font-medium">
                {theme.label}
                {locked && <span className="ml-1.5 text-xs text-amber">Locked</span>}
                {active && <span className="ml-1.5 text-xs text-brand">Active</span>}
              </span>
              <span className="mt-0.5 block text-xs text-muted">{theme.description}</span>
            </button>
          );
        })}
      </div>

      {error && <p className="text-sm text-bust">{error}</p>}
    </section>
  );
}
