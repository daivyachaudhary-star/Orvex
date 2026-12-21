import Link from "next/link";
import { redirect } from "next/navigation";
import { cafeHourly } from "@platform/engines";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n";
import { getStore } from "@/lib/store";
import { basesOf, loadRiskSetup, survivalOn } from "@/lib/risks/load";
import { makeFmt } from "@/lib/simulate/fmt";
import { Card, HeroCard } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Tornado } from "@/components/tornado";
import { ExplainList } from "@/components/explain-figure";
import { SurvivalPanel } from "./survival-panel";

export default async function RisksPage() {
  const store = getStore();
  const r = await loadRiskSetup(store);
  if (!r.ok && r.error === "signed_out") redirect("/login");
  const { lang, t } = await getI18n();
  const R = t.risks;
  if (!r.ok) {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{R.errors[r.error] ?? R.errors.failed}</p>
        <Link href={r.error === "no_business" ? "/onboarding" : "/profile"} className={buttonClass("primary")}>
          {r.error === "no_business" ? t.landing.cta : t.landing.ctaContinue}
        </Link>
      </Card>
    );
  }
  const { setup } = r;
  const sens = cafeHourly.sensitivity(setup.input);
  const explain = cafeHourly.explainWeek(setup.input);
  const today = cafeHourly.simulateCafe(setup.input, { name: "Today", changes: [] });
  const p50s = Object.fromEntries(cafeHourly.FIGURE_KEYS.map((k) => [k, today.baseline[k]!.p50]));
  const rentKnown = setup.survivalFacts.rentMonthly !== null;
  const ask = { salesDropPct: 20, rentRisePct: rentKnown ? 10 : 0 };
  const survival = survivalOn(setup, { salesDropPct: ask.salesDropPct, rentRisePct: rentKnown ? ask.rentRisePct : null, extraMonthly: 0 });
  const f = makeFmt(lang, setup.business.currency);
  const elasticitySource = setup.input.assumptions.priceElasticity ? R.sensitivity.priceSourceTest : R.sensitivity.priceSourceGuess;

  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{R.eyebrow}</p>
        <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.03em] sm:text-[32px]">{R.title}</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-[var(--hero-muted)]">{R.subtitle}</p>
      </HeroCard>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <h2 className="text-[17px] font-extrabold">{R.sensitivity.title}</h2>
          <p className="mb-1 text-[13px] text-muted-foreground">{R.sensitivity.help}</p>
          <p className="mb-4 text-[14px] font-bold">{fill(R.sensitivity.base, { v: f.money(sens.base) })}</p>
          <Tornado t={t} lang={lang} result={sens} />
          <p className="mt-3 text-[12px] text-muted-foreground">
            {fill(R.sensitivity.priceNote, { source: elasticitySource, e: f.num(Math.abs(sens.priceElasticityUsed), 2) })} {R.monthNote}
          </p>
        </Card>
        <Card>
          <h2 className="text-[17px] font-extrabold">{R.explain.title}</h2>
          <p className="mb-2 text-[13px] text-muted-foreground">{R.explain.help}</p>
          <ExplainList t={t} lang={lang} currency={setup.business.currency} figures={explain.baseline} p50s={p50s} bases={basesOf(explain)} />
        </Card>
      </div>

      <Card>
        <h2 className="text-[17px] font-extrabold">{R.survival.title}</h2>
        <p className="mb-4 text-[13px] text-muted-foreground">{R.survival.help}</p>
        <SurvivalPanel
          t={t}
          lang={lang}
          currency={setup.business.currency}
          initial={survival}
          rentKnown={rentKnown}
          cashKnown={setup.survivalFacts.cashReserves !== null}
          initialAsk={ask}
        />
      </Card>

      <Card className="bg-accent-soft">
        <h2 className="text-[17px] font-extrabold text-accent-ink">{R.backtest.cardTitle}</h2>
        <p className="mt-1 text-[14px] text-muted-foreground">{R.backtest.cardHelp}</p>
        <Link href="/risks/backtest" className={buttonClass("primary", "mt-4")}>{R.backtest.open}</Link>
      </Card>
    </div>
  );
}
