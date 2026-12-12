import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/config";
import { hasAcceptedCurrent } from "@/lib/legal/acceptance";

/**
 * Keeps the Supabase session fresh, sends signed-out visitors to /login, and sends signed-in users who
 * haven't accepted the current Terms to /legal/accept. Does nothing in demo mode.
 */
export async function proxy(req: NextRequest) {
  const cfg = supabaseConfig();
  if (!cfg) return NextResponse.next();
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(cfg.url, cfg.anonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await sb.auth.getUser();
  const path = req.nextUrl.pathname;
  if (isPublicPath(path)) return res;
  if (!data.user) return NextResponse.redirect(new URL("/login", req.url));
  if (path === "/legal/accept") return res;

  // Every other page needs a recorded acceptance of the current Terms and Privacy Policy.
  // Fails closed: if the check itself errors (e.g. the migration isn't applied), the user is sent to accept.
  let accepted = false;
  try {
    accepted = await hasAcceptedCurrent(sb);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
  }
  if (!accepted) {
    const to = new URL("/legal/accept", req.url);
    to.searchParams.set("next", path + req.nextUrl.search);
    return NextResponse.redirect(to);
  }
  return res;
}

/** Pages anyone can open without signing in. Everything else needs a signed-in user who has accepted the Terms. */
const PUBLIC_PREFIXES = ["/sample", "/login", "/auth", "/legal/terms", "/legal/privacy", "/legal/cookies"];
export function isPublicPath(path: string): boolean {
  return path === "/" || PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|webp)$).*)"] };
