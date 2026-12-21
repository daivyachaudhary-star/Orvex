/** Why checking a sign-in code failed, in terms the person can act on. */
export type CodeFailure = "format" | "wrongOrExpired" | "rateLimit" | "unavailable";

type AuthErrorLike = { status?: number; code?: string; message?: string };

/**
 * Cleans what the person typed or pasted: drops spaces, dashes and dots.
 * Returns null unless what is left is 6 to 10 digits (Supabase's allowed code lengths; ours is 6).
 */
export function normaliseCode(raw: string): string | null {
  const digits = raw.replace(/[\s\-.\u00a0]/g, "");
  return /^\d{6,10}$/.test(digits) ? digits : null;
}

/**
 * Maps a Supabase verifyOtp error to a reason. Supabase answers a wrong code and an
 * expired one with the same error (otp_expired, "Token has expired or is invalid"),
 * so the two can't be told apart honestly: both become wrongOrExpired.
 */
export function classifyCodeError(e: AuthErrorLike): CodeFailure {
  const code = e.code ?? "";
  if (e.status === 429 || code.startsWith("over_") || /rate limit/i.test(e.message ?? "")) return "rateLimit";
  if (code === "otp_expired" || code === "otp_invalid" || e.status === 403 || /expired|invalid/i.test(e.message ?? "")) return "wrongOrExpired";
  return "unavailable";
}
