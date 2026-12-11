"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Moon, Sun } from "lucide-react";
import { LANGS, type Lang } from "@/i18n";
import { setLanguage, setTheme } from "@/app/preferences";

const SHORT: Record<Lang, string> = { et: "ET", en: "EN", ru: "RU" };

export function LanguageSwitcher({ lang, label, names }: { lang: Lang; label: string; names: Record<Lang, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[12px] bg-muted p-1" aria-busy={pending}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={l === lang}
          title={names[l]}
          onClick={() => start(async () => { await setLanguage(l); router.refresh(); })}
          className={
            "h-7 rounded-lg px-2.5 text-[12px] font-extrabold transition-colors " +
            (l === lang ? "bg-card text-foreground shadow-[0_0_0_1px_var(--border-strong)]" : "text-muted-foreground hover:text-foreground")
          }
        >
          {SHORT[l]}
        </button>
      ))}
    </div>
  );
}

export function ThemeToggle({ labels }: { labels: { light: string; dark: string } }) {
  const toggle = () => {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    void setTheme(dark ? "dark" : "light");
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="grid h-9 w-9 place-items-center rounded-[10px] bg-muted text-foreground hover:bg-[var(--border-strong)]"
      aria-label={`${labels.light} / ${labels.dark}`}
    >
      <Sun className="hidden h-4 w-4 dark:block" aria-hidden />
      <Moon className="h-4 w-4 dark:hidden" aria-hidden />
    </button>
  );
}
