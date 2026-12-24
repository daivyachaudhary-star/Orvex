import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { loadCompany } from "@/lib/company/load";
import { CompanyView } from "@/components/company/company-view";

export const metadata: Metadata = { title: "Dashboard · Orvex", robots: { index: false } };

/** Private: anyone who is not a member of a company gets a plain "not found". */
export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const { c } = await searchParams;
  let data = null;
  try {
    data = await loadCompany(typeof c === "string" ? c : undefined);
  } catch (e) {
    console.error("[company] could not load:", e instanceof Error ? e.message : e);
  }
  if (!data) notFound();
  const { lang, t } = await getI18n();
  return <CompanyView t={t} lang={lang} data={data} />;
}
