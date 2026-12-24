import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n";
import { getStore } from "@/lib/store";
import { makeFormatter } from "@/lib/format";
import { basisCode, survivalFacts, NEVER_DEFAULTED } from "@/lib/onboarding/cafe";
import { Card, HeroCard } from "@/components/ui/card";
import { SourceBadge } from "@/components/ui/source-badge";
import { buttonClass } from "@/components/ui/button";
import { OPTIONAL_KEYS, findEditable } from "@/lib/profile/editable";
import { isSettingKey } from "@/lib/sales/mode";
import { foundSourceOf } from "@/lib/lookup/basis";
import { loadReviewBox } from "@/lib/company/load";
import { ReviewBoxCard } from "@/components/company/review-box";

/** Order facts are shown in. Unknown keys go last, so a new industry's facts still appear. */
const ORDER = ["opening_hours", "customers_per_day", "avg_spend_gross", "revenue_monthly_gross", "staff_on_shift", "staff_hourly_cost", "fixed_costs_monthly", "rent_monthly", "other_fixed_costs_monthly", "cash_reserves", "food_cost_share", "vat_rate", "covers_per_staff_hour", "wait_patience_minutes", "slow_service_loss", "running_cost_per_open_hour", "price_test", "demand_day_shape"];

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ updated?: string }> }) {
  const { updated } = await searchParams;
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  const { lang, t } = await getI18n();
  if (!biz || biz.status !== "active") {
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.profile.noBusiness}</p>
        <Link href="/onboarding" className={buttonClass("primary")}>{t.landing.cta}</Link>
      </Card>
    );
  }
  const [allFacts, goals, locations, reviewBox] = await Promise.all([
    store.currentFacts(biz.id),
    store.goals(biz.id),
    // An older database without the lookup columns still shows the profile.
    store.locations(biz.id).catch(() => []),
    loadReviewBox(),
  ]);
  const foundLocations = locations.filter((l) => l.foundVia);
  const L = t.lookup;
  // Check-in numbers ("actual.*") belong to the decision log, and settings (e.g. how sales are
  // entered) are not facts about the business: neither is shown on the profile.
  const facts = allFacts.filter((f) => !f.key.startsWith("actual.") && !isSettingKey(f.key));
  facts.sort((a, b) => (ORDER.indexOf(a.key) + 1 || 99) - (ORDER.indexOf(b.key) + 1 || 99));
  const fmt = makeFormatter(t, lang, biz.currency);
  const assumed = facts.filter((f) => f.source === "default").length;
  const missing = OPTIONAL_KEYS.filter((k) => !facts.some((f) => f.key === k));
  const survival = survivalFacts(facts);

  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{t.profile.title}</p>
        <h1 className="mt-2 text-[32px] font-extrabold tracking-[-0.03em]">{biz.name}</h1>
        <p className="mt-2 max-w-xl text-[15px] text-[var(--hero-muted)]">{assumed > 0 ? fill(t.profile.assumedCount, { n: assumed }) : t.profile.allYours}</p>
      </HeroCard>
      {updated && (
        <p role="status" className="rounded-[12px] bg-[var(--src-verified-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-verified)]">
          {t.edit.saved}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <ul className="divide-y divide-border">
            {facts.map((f) => (
              <li key={f.key} className="grid gap-1.5 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-start">
                <div>
                  <div className="text-[13px] font-bold text-muted-foreground">{t.profile.facts[f.key] ?? f.key}</div>
                  <div className="text-[15.5px] font-semibold">{fmt.formatFact(f)}</div>
                  {f.source !== "default" && (() => { const fs = foundSourceOf(f.basis); return fs ? (
                    <div className="mt-1 text-[12.5px] text-muted-foreground">{fill(L.hoursBasis, { source: L.sourceName[fs.provider], date: fs.on })}</div>
                  ) : null; })()}
                  {f.key === "fixed_costs_monthly" && survival.fixedFrom === "rent_plus_other" && (
                    <div className="mt-1 text-[12.5px] font-semibold text-muted-foreground">{t.risks.profileFixedReplaced}</div>
                  )}
                  {f.source === "default" && f.basis && (
                    <div className="mt-1 text-[12.5px] text-muted-foreground">{t.sources.basis}: {(() => { const c = basisCode(f.basis); return c ? t.sources.bases[c] : f.basis; })()}</div>
                  )}
                </div>
                <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                  <SourceBadge source={f.source} t={t} />
                  {findEditable(f.key) ? (
                    <Link href={`/profile/edit/${f.key}`} className={buttonClass("link")}>
                      {f.source === "default" ? t.edit.replace : t.edit.change}
                    </Link>
                  ) : (
                    <span className="text-[12px] text-muted-foreground">{t.edit.notEditable}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <div className="grid content-start gap-4">
          {(biz.registry || foundLocations.length > 0) && (
            <Card>
              <h2 className="text-[15px] font-extrabold">{L.profileTitle}</h2>
              <p className="mb-3 text-[13px] text-muted-foreground">{L.profileHelp}</p>
              <dl className="grid gap-3 text-[14px]">
                {biz.registry && (
                  <div>
                    <dt className="flex items-center justify-between gap-2 text-[12.5px] font-bold text-muted-foreground">
                      {L.legalName}
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11.5px]">{L.from.register}</span>
                    </dt>
                    <dd className="font-semibold">{biz.registry.legalName}</dd>
                    <dd className="text-muted-foreground">{fill(L.regCode, { code: biz.registry.code })}</dd>
                    {biz.registry.legalAddress && <dd className="text-muted-foreground">{biz.registry.legalAddress}</dd>}
                    <dd className="text-[12px] text-muted-foreground">{fill(L.checkedOn, { date: biz.registry.checkedOn })}</dd>
                  </div>
                )}
                {foundLocations.length > 0 && (
                  <div>
                    <dt className="text-[12.5px] font-bold text-muted-foreground">{L.locations}</dt>
                    {foundLocations.map((l) => (
                      <dd key={l.id} className="mt-1.5 flex items-start justify-between gap-2">
                        <span>
                          <span className="font-semibold">{l.name}</span>
                          {l.isPrimary && foundLocations.length > 1 && <span className="ml-1.5 text-[12px] font-bold text-accent-ink">{L.main}</span>}
                          {l.address && <span className="block text-muted-foreground">{l.address}</span>}
                        </span>
                        <span className="flex-none rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-bold text-muted-foreground">{L.from[l.foundVia!]}</span>
                      </dd>
                    ))}
                    {locations.length > 1 && <p className="mt-2 text-[12px] text-muted-foreground">{L.otherLocations}</p>}
                  </div>
                )}
              </dl>
            </Card>
          )}
          {missing.length > 0 && (
            <Card>
              <h2 className="text-[15px] font-extrabold">{t.edit.optionalTitle}</h2>
              <p className="mb-3 text-[13px] text-muted-foreground">{t.edit.optionalHelp}</p>
              <ul className="grid gap-2">
                {missing.map((k) => (
                  <li key={k} className="flex items-center justify-between gap-3">
                    <span className="text-[14px] font-semibold">
                      {t.profile.facts[k] ?? k}
                      {(NEVER_DEFAULTED as readonly string[]).includes(k) && (
                        <span className="ml-2 rounded-full bg-[var(--src-default-bg)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--src-default)]">{t.risks.missing}</span>
                      )}
                    </span>
                    <Link href={`/profile/edit/${k}`} className={buttonClass("link")}>
                      {t.edit.add}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card>
            <h2 className="mb-3 text-[15px] font-extrabold">{t.profile.goals}</h2>
            {goals.length === 0 ? (
              <p className="text-muted-foreground">{t.profile.noGoals}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {goals.map((g) => (
                  <li key={g} className="rounded-full bg-accent-soft px-3 py-1 text-[13px] font-bold text-accent-ink">{t.onboarding.goals.options[g] ?? g}</li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <h2 className="text-[15px] font-extrabold">{t.profile.salesTitle}</h2>
            <p className="mt-1 text-[14px] text-muted-foreground">{t.profile.salesBody}</p>
            <Link href="/sales" className={buttonClass("ghost", "mt-4")}>{t.sales.navLink}</Link>
          </Card>
          <Card className="bg-accent-soft">
            <h2 className="text-[15px] font-extrabold text-accent-ink">{t.profile.nextTitle}</h2>
            <p className="mt-1 text-[14px] text-muted-foreground">{t.profile.nextBody}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/simulate" className={buttonClass("primary")}>{t.profile.nextCta}</Link>
              <Link href="/chronos" className={buttonClass("ghost")}>{t.chronos.navLink}</Link>
            </div>
          </Card>
          <Card>
            <h2 className="text-[15px] font-extrabold">{t.risks.navLink}</h2>
            <p className="mt-1 text-[14px] text-muted-foreground">{t.risks.subtitle}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/risks" className={buttonClass("ghost")}>{t.risks.navLink}</Link>
              <Link href="/risks/backtest" className={buttonClass("link")}>{t.risks.backtest.navLink}</Link>
            </div>
          </Card>
          <ReviewBoxCard t={t} box={reviewBox} />
        </div>
      </div>
    </div>
  );
}
