import { getI18n } from "@/i18n/server";
import { sampleSetup } from "@/lib/simulate/run";
import { presetsFor } from "@/lib/simulate/scenario";
import { parseDraftParam } from "@/lib/simulate/draft-url";
import { Simulator } from "../../simulate/simulator";
import { sampleToday } from "../links";

/** One-tap demo of "Try a change" on the demo café, with no account. Every number is a labelled starting assumption, and nothing is saved. */
export default async function SampleTryPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const { draft } = await searchParams;
  const { lang, t } = await getI18n();
  const today = sampleToday();
  const setup = sampleSetup(today);
  return <Simulator t={t} lang={lang} currency={setup.business.currency} today={setup.today} presets={presetsFor(setup.today)} todayDate={today} initial={parseDraftParam(draft)} sample />;
}
