import { cache } from "react";
import { apiJson } from "@/lib/api/server";

export type Profile = {
  id: string;
  username: string | null;
  display_name: string;
  role: "player" | "admin";
  theme: string;
};

export type Viewer = {
  userId: string | null;
  isAnonymous: boolean;
  isPro: boolean;
  isAdmin: boolean;
  profile: Profile | null;
};

const ANONYMOUS_VIEWER: Viewer = {
  userId: null,
  isAnonymous: false,
  isPro: false,
  isAdmin: false,
  profile: null,
};

type MeResponse = {
  userId: string | null;
  isAnonymous: boolean;
  isPro: boolean;
  isAdmin: boolean;
  profile: Profile | null;
};

/** Cached per request so a page and its layout do not both call the API. */
export const getViewer = cache(async (): Promise<Viewer> => {
  try {
    const me = await apiJson<MeResponse>("/me");
    if (!me.userId) return ANONYMOUS_VIEWER;

    return {
      userId: me.userId,
      isAnonymous: me.isAnonymous,
      isPro: me.isPro,
      isAdmin: me.isAdmin,
      profile: me.profile,
    };
  } catch {
    return ANONYMOUS_VIEWER;
  }
});
