import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import { API_INTERNAL_URL } from "@/lib/api/config";

const AUTH_REQUIRED_PREFIXES = ["/account", "/stats", "/submit", "/duel", "/admin"];
const AUTH_ROUTES = ["/login"];

function safeRedirectTarget(raw: string | null): string {
  // Reject protocol-relative and absolute URLs so `next` cannot become an open redirect.
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

type AccessClaims = {
  uid: string;
  email?: string;
  anon: boolean;
};

async function readClaims(request: NextRequest): Promise<AccessClaims | null> {
  const token = request.cookies.get("ng_access")?.value;
  const secret = process.env.AUTH_JWT_SECRET;
  if (!token || !secret) return null;

  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
    return payload as unknown as AccessClaims;
  } catch {
    // Expired or invalid -- treated as signed out. The client-side API
    // wrapper (src/lib/game/client.ts) refreshes the token on a 401 for
    // game actions; middleware just needs a conservative "are they in".
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const claims = await readClaims(request);
  const isAnonymous = claims?.anon === true;

  if (AUTH_REQUIRED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    // Anonymous sessions can play the daily game but cannot reach account surfaces.
    if (!claims || isAnonymous) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", path);
      return NextResponse.redirect(loginUrl);
    }
  }

  // The API is protected regardless; this just avoids showing admin-only
  // chrome to people who would get a 403 anyway.
  if (path.startsWith("/admin") && claims) {
    const meResponse = await fetch(`${API_INTERNAL_URL}/me`, {
      headers: { Cookie: request.headers.get("cookie") ?? "" },
    });
    const me = (await meResponse.json().catch(() => ({}))) as { isAdmin?: boolean };

    if (!me.isAdmin) {
      return NextResponse.redirect(new URL("/", request.url));
    }
  }

  if (AUTH_ROUTES.some((route) => path.startsWith(route)) && claims && !isAnonymous) {
    const target = safeRedirectTarget(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(target, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
