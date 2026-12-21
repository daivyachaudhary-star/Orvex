"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/supabase/config";
import { classifyMagicLinkError, describeAuthError, type MagicLinkFailure } from "@/lib/auth/magic-link-error";
import { classifyCodeError, normaliseCode, type CodeFailure } from "@/lib/auth/otp-code";

export type MagicLinkState =
  | { status: "idle" }
  | { status: "sent"; email: string; sentAt: number }
  | { status: "error"; reason: MagicLinkFailure; email?: string };

/** Emails one message that holds both a 6-digit code and the sign-in link (the template decides which shows). */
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
    if (!error) return { status: "sent", email: email.data, sentAt: Date.now() };
    console.error("magic link failed:", describeAuthError(error));
    return { status: "error", reason: classifyMagicLinkError(error), email: email.data };
  } catch (e) {
    console.error("magic link failed (exception):", e instanceof Error ? e.message : String(e));
    return { status: "error", reason: "unavailable", email: email.data };
  }
}

export type CodeState = { status: "idle" } | { status: "error"; reason: CodeFailure };

/** Checks the code from the email and signs in right here, in the tab the person already has open. */
export async function verifyCode(_: unknown, form: FormData): Promise<CodeState> {
  if (isDemoMode()) return { status: "error", reason: "unavailable" };
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  const token = normaliseCode(String(form.get("code") ?? ""));
  if (!token) return { status: "error", reason: "format" };
  if (!email.success) return { status: "error", reason: "unavailable" };
  try {
    const sb = await createSupabaseServer();
    const { error } = await sb.auth.verifyOtp({ email: email.data, token, type: "email" });
    if (error) {
      console.error("code sign-in failed:", describeAuthError(error));
      return { status: "error", reason: classifyCodeError(error) };
    }
  } catch (e) {
    console.error("code sign-in failed (exception):", e instanceof Error ? e.message : String(e));
    return { status: "error", reason: "unavailable" };
  }
  redirect("/onboarding");
}
