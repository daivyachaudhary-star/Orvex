/** Why sending a sign-in link failed, in terms the person can act on. */
export type MagicLinkFailure = "invalid" | "rateLimit" | "notAllowed" | "unavailable";

type AuthErrorLike = { status?: number; code?: string; message?: string; name?: string };

const NOT_ALLOWED = new Set(["email_address_not_authorized", "signup_disabled", "otp_disabled", "email_provider_disabled"]);
const INVALID = new Set(["email_address_invalid", "validation_failed"]);

/** Maps a Supabase Auth error to a reason. Unknown errors (bad key, server trouble) become "unavailable". */
export function classifyMagicLinkError(e: AuthErrorLike): MagicLinkFailure {
  const code = e.code ?? "";
  if (e.status === 429 || code.startsWith("over_") || /rate limit/i.test(e.message ?? "")) return "rateLimit";
  if (NOT_ALLOWED.has(code)) return "notAllowed";
  if (INVALID.has(code)) return "invalid";
  return "unavailable";
}

/** A one-line log entry with the real reason. Holds no keys or email address. */
export function describeAuthError(e: AuthErrorLike): string {
  return `status=${e.status ?? "?"} code=${e.code ?? "?"} name=${e.name ?? "?"} message=${e.message ?? "?"}`;
}
