import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { todayIn } from "@/lib/decisions/record";
import { Card, HeroCard } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { DecisionList } from "@/components/decisions/decision-list";

export default async function DecisionsPage() {
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  const { lang, t } = await getI18n();
  const s = t.decisions.list;
  if (!biz || biz.status !== "active") {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.profile.noBusiness}</p>
        <Link href="/onboarding" className={buttonClass("primary")}>{t.landing.cta}</Link>
      </Card>
    );
  }
  const decisions = await store.listDecisions(biz.id);
  const today = todayIn(biz.timezone);

  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{s.eyebrow}</p>
        <h1 className="mt-2 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{s.title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{s.subtitle}</p>
      </HeroCard>

      {decisions.length === 0 ? (
        <Card className="text-center">
          <p className="mb-4 text-muted-foreground">{s.empty}</p>
          <Link href="/simulate" className={buttonClass("primary")}>{s.emptyCta}</Link>
        </Card>
      ) : (
        <DecisionList t={t} lang={lang} currency={biz.currency} today={today} decisions={decisions} href={(id) => `/decisions/${id}`} />
      )}
      {decisions.length > 0 && (
        <div>
          <Link href="/simulate" className={buttonClass("ghost")}>{s.newCta}</Link>
        </div>
      )}
    </div>
  );
}
