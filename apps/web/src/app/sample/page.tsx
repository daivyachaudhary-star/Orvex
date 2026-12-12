import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { sampleSetup } from "@/lib/simulate/run";
import { presetsFor } from "@/lib/simulate/scenario";
import { Simulator } from "../simulate/simulator";

/**
 * One-tap demo: the full "Try a change" screen on the sample café, with no account. Every number is a labelled
 * starting assumption, and nothing is saved.
 */
export default async function SamplePage() {
  const { lang, t } = await getI18n();
  const today = new Date().toISOString().slice(0, 10);
  const setup = sampleSetup(today);
  const user = await getStore().getUser();
  return (
    <div className="grid gap-4">
      <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">
        <p className="flex items-start gap-2">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {t.sample.banner}
        </p>
        <Link href={user ? "/onboarding" : "/login"} className="rounded-full bg-primary px-4 py-2 text-[13.5px] text-primary-ink hover:bg-primary-hover">
          {t.sample.own}
        </Link>
      </div>
      <Simulator t={t} lang={lang} currency={setup.business.currency} today={setup.today} presets={presetsFor(setup.today)} todayDate={today} sample />
    </div>
  );
}
