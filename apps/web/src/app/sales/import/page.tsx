import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { loadSalesSetup } from "@/lib/sales/insights";
import { buttonClass } from "@/components/ui/button";
import { CsvUpload } from "./csv-upload";

export default async function ImportPage() {
  const s = await loadSalesSetup(getStore());
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  const { t } = await getI18n();
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <div>
        <Link href="/sales" className={buttonClass("link")}>← {t.sales.title}</Link>
        <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.03em]">{t.sales.upload.title}</h1>
        <p className="text-muted-foreground">{t.sales.upload.help}</p>
      </div>
      <CsvUpload t={t} />
    </div>
  );
}
