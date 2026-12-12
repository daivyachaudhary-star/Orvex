import Link from "next/link";
import { Hourglass, LifeBuoy, Sprout } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { Card } from "@/components/ui/card";
import { LaptopHero } from "./laptop-hero";

const ICONS = [Sprout, LifeBuoy, Hourglass];

export default async function Home() {
  const { t } = await getI18n();
  const store = getStore();
  const user = await store.getUser();
  const biz = user ? await store.getMyBusiness() : null;
  const href = !user ? "/login" : biz?.status === "active" ? "/profile" : "/onboarding";
  const cta = biz?.status === "active" ? t.landing.ctaContinue : t.landing.cta;

  return (
    <div className="grid gap-4">
      <LaptopHero intro={t.landing.laptopIntro} eyebrow={t.landing.eyebrow} title={t.landing.title} subtitle={t.landing.subtitle} cta={cta} href={href} caption={t.landing.screenCaption} />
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
