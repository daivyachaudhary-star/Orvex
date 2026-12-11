"use server";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang } from "@/i18n";

const YEAR = 60 * 60 * 24 * 365;

export async function setLanguage(lang: string) {
  if (!isLang(lang)) return;
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: YEAR, sameSite: "lax" });
}

export async function setTheme(theme: string) {
  if (theme !== "light" && theme !== "dark") return;
  (await cookies()).set("theme", theme, { path: "/", maxAge: YEAR, sameSite: "lax" });
}
