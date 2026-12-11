"use server";
import { redirect } from "next/navigation";
import { getLang } from "@/i18n/server";
import { isDemoMode } from "@/lib/supabase/config";
import { createSupabaseServer } from "@/lib/supabase/server";
import { demoRecordAcceptance, insertAcceptance, safeNext } from "@/lib/legal/acceptance";

export async function acceptLegal(_: unknown, form: FormData): Promise<{ status: "idle" | "required" | "error" }> {
  if (form.get("terms") !== "on" || form.get("business") !== "on") return { status: "required" };
  const lang = await getLang();
  const next = safeNext(form.get("next"));
  if (isDemoMode()) {
    demoRecordAcceptance(lang);
  } else {
    try {
      const sb = await createSupabaseServer();
      const { data } = await sb.auth.getUser();
      if (!data.user) redirect("/login");
      await insertAcceptance(sb, lang);
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("legal_acceptance")) {
        console.error(e.message);
        return { status: "error" };
      }
      throw e; // redirect() works by throwing; let it through
    }
  }
  redirect(next);
}
