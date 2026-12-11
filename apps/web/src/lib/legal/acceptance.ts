import { PRIVACY_VERSION, TERMS_VERSION } from "@/legal/versions";

/** One recorded "I accept". The database sets the user and the time itself; the browser cannot. */
export interface Acceptance {
  termsVersion: string;
  privacyVersion: string;
  lang: string;
  acceptedAt: string;
}

/** The shape of the Supabase client we use here, so the proxy and server code can share this. */
interface QueryClient {
  from(table: "legal_acceptance"): any;
}

/**
 * True when the signed-in user has accepted the current Terms and Privacy Policy versions.
 * Throws if the query fails, so callers fail closed (no access without a recorded acceptance).
 */
export async function hasAcceptedCurrent(sb: QueryClient): Promise<boolean> {
  const { data, error } = await sb
    .from("legal_acceptance")
    .select("id")
    .eq("terms_version", TERMS_VERSION)
    .eq("privacy_version", PRIVACY_VERSION)
    .limit(1);
  if (error) throw new Error(`legal_acceptance check failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Has this user accepted any earlier version? Used to say "our terms have changed" instead of "before you start". */
export async function hasAcceptedAny(sb: QueryClient): Promise<boolean> {
  const { data, error } = await sb.from("legal_acceptance").select("id").limit(1);
  if (error) throw new Error(`legal_acceptance check failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function insertAcceptance(sb: QueryClient, lang: string): Promise<void> {
  const { error } = await sb
    .from("legal_acceptance")
    .insert({ terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, lang });
  if (error) throw new Error(`legal_acceptance insert failed: ${error.message}`);
}

/** Demo mode keeps acceptances in memory, like the rest of the demo data. */
const g = globalThis as unknown as { __orvexDemoAcceptances?: Acceptance[] };
export const demoAcceptances = (g.__orvexDemoAcceptances ??= []);

export function demoHasAccepted(): { current: boolean; any: boolean } {
  return {
    current: demoAcceptances.some((a) => a.termsVersion === TERMS_VERSION && a.privacyVersion === PRIVACY_VERSION),
    any: demoAcceptances.length > 0,
  };
}

export function demoRecordAcceptance(lang: string) {
  demoAcceptances.push({ termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, lang, acceptedAt: new Date().toISOString() });
}

/** Only same-site paths, so the accept page can't be used to send people elsewhere. */
export function safeNext(next: unknown, fallback = "/onboarding"): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
