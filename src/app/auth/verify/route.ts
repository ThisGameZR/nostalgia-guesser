import { NextResponse, type NextRequest } from "next/server";
import { apiFetch } from "@/lib/api/server";
import { safeNextPath } from "@/lib/redirect";

/**
 * Landing point for the magic-link email (see api/internal/authsvc's
 * RequestMagicLink, which builds this exact URL). Forwards the token to
 * the Go API, then relays its Set-Cookie response onto the browser before
 * redirecting -- this fetch is server-to-server, so the cookies Go issues
 * don't reach the browser on their own.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (!token) {
    return NextResponse.redirect(new URL("/login?error=missing_code", request.url));
  }

  const apiResponse = await apiFetch(`/auth/verify?token=${encodeURIComponent(token)}`, {
    method: "GET",
  });

  if (!apiResponse.ok) {
    return NextResponse.redirect(new URL("/login?error=invalid_link", request.url));
  }

  const redirect = NextResponse.redirect(new URL(next, request.url));
  for (const cookie of apiResponse.headers.getSetCookie()) {
    redirect.headers.append("Set-Cookie", cookie);
  }
  return redirect;
}
