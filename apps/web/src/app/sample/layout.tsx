import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { SampleTabs } from "@/components/sample-tabs";

/** The demo café: a banner that says so on every screen, and tabs between its screens. */
export default async function SampleLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getI18n();
  const user = await getStore().getUser();
  const tabs = t.demo.tabs;
  return (
    <div className="grid gap-4">
      <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-bold text-[var(--src-default)]">
        <p className="flex max-w-3xl items-start gap-2">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {t.demo.banner}
        </p>
        <Link href={user ? "/onboarding" : "/login"} className="rounded-full bg-primary px-4 py-2 text-[13.5px] text-primary-ink hover:bg-primary-hover">
          {t.sample.own}
        </Link>
      </div>
      <SampleTabs
        label={t.demo.name}
        items={[
          { href: "/sample", label: tabs.today },
          { href: "/sample/try", label: tabs.try },
          { href: "/sample/decisions", label: tabs.decisions },
          { href: "/sample/activity", label: tabs.activity },
        ]}
      />
      {children}
    </div>
  );
}
