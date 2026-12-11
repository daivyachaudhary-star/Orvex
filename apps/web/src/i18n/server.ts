import "server-only";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, getDict, isLang, langFromHeader, type Lang } from ".";

export async function getLang(): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(c)) return c;
  return langFromHeader((await headers()).get("accept-language"));
}

export async function getI18n() {
  const lang = await getLang();
  return { lang, t: getDict(lang) };
}
