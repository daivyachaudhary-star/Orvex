"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/supabase/config";

/**
 * Logs the owner out on this device, or on every device when the form sends scope=global
 * (Supabase then revokes all of the account's refresh tokens): Supabase ends the session and clears its auth cookies,
 * cached pages are dropped, and the owner lands on the public landing page.
 */
export async function signOut(form?: FormData) {
  const scope = form?.get("scope") === "global" ? "global" : "local";
  if (!isDemoMode()) {
    try {
      const sb = await createSupabaseServer();
      const { error } = await sb.auth.signOut({ scope });
      if (error) console.error("sign out failed:", error.status, error.code ?? error.message);
    } catch (e) {
      console.error("sign out failed (exception):", e instanceof Error ? e.message : String(e));
    }
    // Belt and braces: drop any Supabase auth cookie left behind (for example if the session had already expired).
    const jar = await cookies();
    for (const c of jar.getAll()) if (/^sb-.+-auth-token(\.\d+)?$/.test(c.name)) jar.delete(c.name);
  }
  revalidatePath("/", "layout");
  redirect("/");
}
