import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { loadSalesSetup } from "@/lib/sales/insights";
import { addDays, isDay } from "@/lib/sales/day";
import { dayLabel } from "@/lib/sales/labels";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { EntryTiles } from "./entry-tiles";

export default async function EntryPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const store = getStore();
  const s = await loadSalesSetup(store);
  if (!s.ok) redirect(s.error === "signed_out" ? "/login" : "/onboarding");
  const { lang, t } = await getI18n();
  const q = (await searchParams).day;
  const day = isDay(q) && q <= s.today ? q : s.today;
  if (s.menu.length === 0) {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.sales.noMenu}</p>
        <Link href="/menu" className={buttonClass("primary")}>{t.sales.addMenu}</Link>
      </Card>
    );
  }
  const prev = addDays(day, -1);
  const rows = await store.sales(s.business.id, prev, day);
  const pick = (d: string) => Object.fromEntries(rows.filter((r) => r.day === d).map((r) => [r.offeringId, { sold: r.sold, unsold: r.unsold }]));
  return (
    <EntryTiles
      key={day}
      t={t}
      day={day}
      today={s.today}
      dayText={dayLabel(t, lang, day, s.today)}
      menu={s.menu.map((o) => ({ id: o.id, name: o.name, madeAhead: o.madeAhead }))}
      saved={pick(day)}
      previous={pick(prev)}
      prevDay={prev}
      nextDay={day < s.today ? addDays(day, 1) : null}
    />
  );
}
