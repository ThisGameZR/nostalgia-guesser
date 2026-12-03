"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiFetch } from "@/lib/api/server";
import { isThemeId } from "@/lib/themes";

const profileSchema = z.object({
  display_name: z.string().trim().min(2).max(24),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(20)
    .regex(/^[a-z0-9_]+$/, "Use letters, numbers and underscores only"),
});

export type ActionResult = { ok: boolean; message?: string };

export async function updateProfile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = profileSchema.safeParse({
    display_name: formData.get("display_name"),
    username: formData.get("username"),
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check those values." };
  }

  const response = await apiFetch("/profile", {
    method: "POST",
    body: JSON.stringify({ displayName: parsed.data.display_name, username: parsed.data.username }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}) as { error?: string });
    return { ok: false, message: body.error ?? "Could not save." };
  }

  revalidatePath("/account");
  return { ok: true, message: "Saved." };
}

export async function setTheme(theme: string): Promise<ActionResult> {
  if (!isThemeId(theme)) return { ok: false, message: "Unknown theme." };

  const response = await apiFetch("/profile/theme", {
    method: "POST",
    body: JSON.stringify({ theme }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}) as { error?: string });
    return { ok: false, message: body.error ?? "Could not save." };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
