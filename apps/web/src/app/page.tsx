import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, FlaskConical, Hourglass, LifeBuoy, Sprout } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { Card, HeroCard, RiseTitle } from "@/components/ui/card";

const ICONS = [Sprout, LifeBuoy, Hourglass];

export default async function Home() {
  const { t } = await getI18n();
  const store = getStore();
  const user = await store.getUser();
  const biz = user ? await store.getMyBusiness() : null;
  // An owner with a set-up business starts their day on Today.
  if (biz?.status === "active") redirect("/today");
  const href = !user ? "/login" : "/onboarding";
  const cta = t.landing.cta;

  return (
    <div className="grid gap-4">
      <HeroCard className="min-h-[340px] sm:p-10">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{t.landing.eyebrow}</p>
        <RiseTitle text={t.landing.title} className="max-w-2xl text-[34px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[46px]" />
        <p className="fade-up mt-4 max-w-xl text-[16px] leading-relaxed text-[var(--hero-muted)]" style={{ animationDelay: "250ms" }}>
          {t.landing.subtitle}
        </p>
        <div className="fade-up mt-7 flex flex-wrap items-center gap-3" style={{ animationDelay: "350ms" }}>
          <Link href={href} className="inline-flex h-12 items-center gap-2 rounded-full bg-[var(--hero-ink)] px-5 text-[15px] font-bold text-accent-deep hover:bg-white">
            {cta} <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link href="/sample" className="inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] font-bold text-[var(--hero-ink)] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--hero-ink)_45%,transparent)] hover:bg-white/10">
            <FlaskConical className="h-4 w-4" aria-hidden /> {t.landing.sampleCta}
          </Link>
        </div>
      </HeroCard>
      <div className="grid gap-4 sm:grid-cols-3">
        {t.landing.pillars.map((p, i) => {
          const Icon = ICONS[i]!;
          return (
            <Card key={p.title} className="fade-up" style={{ animationDelay: `${450 + i * 80}ms` }}>
              <span className="mb-3 grid h-9 w-9 place-items-center rounded-[10px] bg-accent-soft text-accent-ink">
                <Icon className="h-4.5 w-4.5" aria-hidden />
              </span>
              <h2 className="text-[17px] font-extrabold tracking-[-0.02em]">{p.title}</h2>
              <p className="mt-1 text-[14px] text-muted-foreground">{p.body}</p>
            </Card>
          );
        })}
      </div>
      <p className="px-1 text-[13px] text-muted-foreground">{t.landing.honesty}</p>
    </div>
  );
}
