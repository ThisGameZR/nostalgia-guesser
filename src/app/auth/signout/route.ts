import { NextResponse, type NextRequest } from "next/server";
import { apiFetch } from "@/lib/api/server";

export async function POST(request: NextRequest) {
  const apiResponse = await apiFetch("/auth/logout", { method: "POST" });
  const redirect = NextResponse.redirect(new URL("/", request.url), { status: 303 });

  // Go clears the session cookies via Set-Cookie on its own response; relay
  // those onto the browser-facing response since this fetch was server-to-server.
  for (const cookie of apiResponse.headers.getSetCookie()) {
    redirect.headers.append("Set-Cookie", cookie);
  }

  return redirect;
}
