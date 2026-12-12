"use server";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/supabase/config";
import { classifyMagicLinkError, describeAuthError, type MagicLinkFailure } from "@/lib/auth/magic-link-error";

export type MagicLinkState = { status: "idle" | "sent" } | { status: "error"; reason: MagicLinkFailure };

export async function sendMagicLink(_: unknown, form: FormData): Promise<MagicLinkState> {
  if (isDemoMode()) {
    console.error("magic link failed: Supabase is not configured (demo mode)");
    return { status: "error", reason: "unavailable" };
  }
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { status: "error", reason: "invalid" };
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  try {
    const sb = await createSupabaseServer();
    const { error } = await sb.auth.signInWithOtp({ email: email.data, options: { emailRedirectTo: `${site}/auth/callback` } });
    if (!error) return { status: "sent" };
    console.error("magic link failed:", describeAuthError(error));
    return { status: "error", reason: classifyMagicLinkError(error) };
  } catch (e) {
    console.error("magic link failed (exception):", e instanceof Error ? e.message : String(e));
    return { status: "error", reason: "unavailable" };
  }
}
