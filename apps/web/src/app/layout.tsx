import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import { cookies } from "next/headers";
import Link from "next/link";
import "./globals.css";
import { getI18n } from "@/i18n/server";
import { getDict, LANGS, type Lang } from "@/i18n";
import { isDemoMode } from "@/lib/supabase/config";
import { LanguageSwitcher, ThemeToggle } from "@/components/preferences";
import { LEGAL_DOCS } from "@/legal/types";

const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = { title: "Orvex", description: "Explore your business's possible futures" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, t } = await getI18n();
  const dark = (await cookies()).get("theme")?.value === "dark";
  const names = Object.fromEntries(LANGS.map((l) => [l, getDict(l).langName])) as Record<Lang, string>;
  return (
    <html lang={lang} className={`${manrope.variable} ${dark ? "dark" : ""}`}>
      <body className="min-h-screen">
        {isDemoMode() && (
          <div className="bg-[var(--src-default-bg)] px-4 py-2 text-center text-[13px] font-semibold text-[var(--src-default)]">{t.common.demoBanner}</div>
        )}
        <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 text-[17px] font-extrabold tracking-[-0.02em]">
            <span className="grid h-7 w-7 place-items-center rounded-lg text-on-accent" style={{ background: "linear-gradient(135deg,var(--accent-bright),var(--accent-deep))" }} aria-hidden>
              O
            </span>
            {t.common.appName}
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher lang={lang} label={t.common.language} names={names} />
            <ThemeToggle labels={{ light: t.common.themeLight, dark: t.common.themeDark }} />
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">{children}</main>
        <footer className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[var(--border)] px-4 py-6 text-[13px] text-muted-foreground sm:px-6">
          <p>{t.legal.footerNote}</p>
          <nav aria-label={t.legal.contents} className="flex flex-wrap gap-x-4 gap-y-1">
            {LEGAL_DOCS.map((k) => (
              <Link key={k} href={`/legal/${k}`} className="font-semibold hover:text-foreground hover:underline underline-offset-[3px]">
                {t.legal[k]}
              </Link>
            ))}
          </nav>
        </footer>
      </body>
    </html>
  );
}
