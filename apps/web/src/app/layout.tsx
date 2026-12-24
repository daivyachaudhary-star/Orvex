import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import { cookies } from "next/headers";
import Link from "next/link";
import "./globals.css";
import { getI18n } from "@/i18n/server";
import { getDict, LANGS, type Lang } from "@/i18n";
import { isDemoMode } from "@/lib/supabase/config";
import { LanguageSwitcher, ThemePicker } from "@/components/preferences";
import { parseTheme, themeAttrs, THEME_COOKIE } from "@/lib/theme";
import { LEGAL_DOCS } from "@/legal/types";
import { Search } from "lucide-react";
import { Dock, Sidebar, SignOutButton } from "@/components/shell-nav";
import { ReviewAsk } from "@/components/company/review-ask";

const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = { title: "Orvex", description: "Explore your business's possible futures" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, t } = await getI18n();
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const attrs = themeAttrs(theme);
  // Shows "Log out" when a Supabase session cookie is present. Checked from the cookie, not the auth server,
  // so the layout adds no network call to every page. Demo mode has no accounts, so nothing to log out of.
  const signedIn = !isDemoMode() && jar.getAll().some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  const names = Object.fromEntries(LANGS.map((l) => [l, getDict(l).langName])) as Record<Lang, string>;
  return (
    <html lang={lang} className={`${manrope.variable} ${attrs.className}`} data-theme={attrs.dataTheme}>
      <body className="min-h-screen">
        <div className="scene" aria-hidden />
        {isDemoMode() && (
          <div className="px-4 py-2 text-center text-[13px] font-semibold text-[var(--src-default)] [background:linear-gradient(var(--src-default-bg),var(--src-default-bg)),var(--card-solid)]">{t.common.demoBanner}</div>
        )}
        <div className="mx-auto w-full max-w-[1180px] px-3 pt-4 sm:px-6 sm:pt-6 lg:max-w-[1460px]">
          <header className="glass-rail flex min-h-[60px] items-center justify-between gap-3 rounded-full py-1.5 pl-2 pr-2 sm:pl-3">
            <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-full pr-2">
              <span className="pick grid h-9 w-9 place-items-center rounded-full text-[15px] font-extrabold" aria-hidden>
                O
              </span>
              <span className="leading-tight">
                <span className="block text-[14px] font-extrabold uppercase tracking-[0.14em]">{t.common.appName}</span>
                <span className="hidden text-[11.5px] font-semibold text-muted-foreground sm:block">{t.common.tagline}</span>
              </span>
            </Link>
            <Link
              href="/chronos"
              className="hidden h-11 min-w-0 max-w-[420px] flex-1 items-center gap-2.5 rounded-full bg-muted px-2 text-[13.5px] font-bold shadow-[inset_0_0_0_1px_var(--border)] hover:bg-card md:flex"
            >
              <span className="h-7 w-7 shrink-0 rounded-full bg-[image:var(--orb)] shadow-[inset_0_-2px_4px_rgb(0_0_0/.2)]" aria-hidden />
              <span className="truncate">{t.common.askBar}</span>
              <Search className="ml-auto mr-1.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
            <div className="flex shrink-0 items-center gap-1.5">
              <LanguageSwitcher lang={lang} label={t.common.language} names={names} />
              <ThemePicker theme={theme} label={t.common.theme} names={t.common.themes} />
              {signedIn && <SignOutButton label={t.common.signOut} allLabel={t.common.signOutAll} className="lg:hidden" />}
            </div>
          </header>

          <div className="mt-4 sm:mt-5 lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-5">
            <Sidebar
              label={t.common.navMain}
              collapseLabel={t.common.sidebarCollapse}
              expandLabel={t.common.sidebarExpand}
              signOutLabel={signedIn ? t.common.signOut : undefined}
              signOutAllLabel={signedIn ? t.common.signOutAll : undefined}
              items={[
                { key: "today", href: "/today", label: t.today.navLink, hint: t.common.side.today },
                { key: "profile", href: "/profile", label: t.profile.title, hint: t.common.side.profile },
                { key: "sales", href: "/sales", label: t.sales.navLink, hint: t.common.side.sales },
                { key: "menu", href: "/menu", label: t.common.navMenu, hint: t.common.side.menu },
                { key: "simulate", href: "/simulate", label: t.simulate.navLink, hint: t.common.side.simulate },
                { key: "decisions", href: "/decisions", label: t.decisions.navLink, hint: t.common.side.decisions },
                { key: "risks", href: "/risks", label: t.risks.navLink, hint: t.risks.side },
                { key: "chronos", href: "/chronos", label: t.chronos.navLink, hint: t.common.side.chronos },
                { key: "activity", href: "/activity", label: t.activity.navLink, hint: t.common.side.activity },
              ]}
            />
            <div className="glass-frame min-w-0 rounded-[28px] p-3 sm:rounded-[36px] sm:p-6 lg:p-8">
              <main className="frame-in mx-auto max-w-5xl">{children}</main>
            </div>
          </div>

          <footer className="px-3 pb-32 pt-6 lg:pb-10 text-[13px] text-foreground sm:px-6">
            {/* A light glass strip under the text: the backdrop is darkest at the bottom, where bare text fell below 4.5:1. */}
            <div className="rounded-[20px] bg-[var(--card)] px-4 py-3 shadow-[inset_0_0_0_1px_var(--border)]">
            <p className="mb-3 text-[12.5px]">{t.common.disclaimer}</p>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <p>{t.legal.footerNote}</p>
              <nav aria-label={t.legal.contents} className="flex flex-wrap gap-x-4 gap-y-1">
                {LEGAL_DOCS.map((k) => (
                  <Link key={k} href={`/legal/${k}`} className="font-semibold hover:text-foreground hover:underline underline-offset-[3px]">
                    {t.legal[k]}
                  </Link>
                ))}
              </nav>
            </div>
            </div>
          </footer>
        </div>
        <Dock
          label={t.common.navMain}
          items={[
            { key: "today", href: "/today", label: t.today.navLink, short: t.common.dockShort.today },
            { key: "sales", href: "/sales", label: t.sales.navLink, short: t.common.dockShort.sales },
            { key: "simulate", href: "/simulate", label: t.simulate.navLink, short: t.common.dockShort.simulate },
            { key: "decisions", href: "/decisions", label: t.decisions.navLink, short: t.common.dockShort.decisions },
            { key: "chronos", href: "/chronos", label: t.chronos.navLink, short: t.common.dockShort.chronos },
          ]}
        />
        {(signedIn || isDemoMode()) && <ReviewAsk c={t.company} />}
      </body>
    </html>
  );
}
