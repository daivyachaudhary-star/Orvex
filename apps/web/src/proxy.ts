import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/config";

/** Keeps the Supabase session fresh and sends signed-out visitors to /login. Does nothing in demo mode. */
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
  const protectedPath = ["/onboarding", "/profile"].some((p) => req.nextUrl.pathname.startsWith(p));
  if (!data.user && protectedPath) return NextResponse.redirect(new URL("/login", req.url));
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|webp)$).*)"] };
