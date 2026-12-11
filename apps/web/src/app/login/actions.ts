"use server";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/supabase/config";

export async function sendMagicLink(_: unknown, form: FormData): Promise<{ status: "idle" | "sent" | "error" }> {
  if (isDemoMode()) return { status: "error" };
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { status: "error" };
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const sb = await createSupabaseServer();
  const { error } = await sb.auth.signInWithOtp({ email: email.data, options: { emailRedirectTo: `${site}/auth/callback` } });
  if (error) console.error("magic link failed:", error.message);
  return { status: error ? "error" : "sent" };
}
