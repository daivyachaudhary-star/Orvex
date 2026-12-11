import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { loadSalesSetup } from "@/lib/sales/insights";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { LiveTiles } from "./live-tiles";

export default async function LivePage() {
  const store = getStore();
  const s = await loadSalesSetup(store);
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  const { t } = await getI18n();
  if (s.menu.length === 0) {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.sales.noMenu}</p>
        <Link href="/menu" className={buttonClass("primary")}>{t.sales.addMenu}</Link>
      </Card>
    );
  }
  const rows = await store.sales(s.business.id, s.today, s.today);
  return (
    <LiveTiles
      t={t}
      menu={s.menu.map((o) => ({ id: o.id, name: o.name }))}
      initial={Object.fromEntries(rows.map((r) => [r.offeringId, r.sold]))}
    />
  );
}
