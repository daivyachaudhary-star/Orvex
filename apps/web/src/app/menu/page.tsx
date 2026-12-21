import { redirect } from "next/navigation";
import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { MenuPageEditor } from "./menu-page-editor";
import { toDraft } from "./draft";

export default async function MenuPage() {
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  const { t } = await getI18n();
  if (!biz || biz.status !== "active") {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.profile.noBusiness}</p>
        <Link href="/onboarding" className={buttonClass("primary")}>{t.landing.cta}</Link>
      </Card>
    );
  }
  const menu = await store.offerings(biz.id);
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <div>
        <Link href="/sales" className={buttonClass("link")}>← {t.sales.title}</Link>
        <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.03em]">{t.menu.title}</h1>
        <p className="text-muted-foreground">{t.menu.help}</p>
      </div>
      {menu.some((o) => o.unitPrice == null || o.unitPrice <= 0) && (
        <p role="status" className="rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">{t.menu.missingBanner}</p>
      )}
      <MenuPageEditor
        t={t}
        currencySymbol={biz.currency === "EUR" ? "€" : biz.currency}
        initial={menu.map(toDraft)}
      />
    </div>
  );
}
