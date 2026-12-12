import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { loadSimulationSetup } from "@/lib/simulate/run";
import { presetsFor } from "@/lib/simulate/scenario";
import { todayIn } from "@/lib/decisions/record";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Simulator } from "./simulator";
import { parseDraftParam } from "@/lib/simulate/draft-url";
import { chronosProvider } from "@/lib/chronos/model";

export default async function SimulatePage({ searchParams }: { searchParams: Promise<{ updated?: string; draft?: string }> }) {
  const { updated, draft } = await searchParams;
  const store = getStore();
  const setup = await loadSimulationSetup(store);
  if (!setup.ok && setup.error === "signed_out") redirect("/login");
  const { lang, t } = await getI18n();
  if (!setup.ok) {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.simulate.errors[setup.error]}</p>
        <Link href={setup.error === "no_business" ? "/onboarding" : "/profile"} className={buttonClass("primary")}>
          {setup.error === "no_business" ? t.landing.cta : t.landing.ctaContinue}
        </Link>
      </Card>
    );
  }
  return <Simulator t={t} lang={lang} currency={setup.business.currency} today={setup.today} presets={presetsFor(setup.today)} updated={Boolean(updated)} todayDate={todayIn(setup.business.timezone)} initial={parseDraftParam(draft)} aiOn={chronosProvider() !== "builtin"} />;
}
