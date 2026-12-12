"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { LANGS, type Lang } from "@/i18n";
import { setLanguage, setTheme } from "@/app/preferences";
import { SWATCH, THEMES, themeAttrs, type Theme } from "@/lib/theme";

const SHORT: Record<Lang, string> = { et: "ET", en: "EN", ru: "RU" };

export function LanguageSwitcher({ lang, label, names }: { lang: Lang; label: string; names: Record<Lang, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-muted p-1 shadow-[inset_0_0_0_1px_var(--border)]" aria-busy={pending}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={l === lang}
          title={names[l]}
          onClick={() => start(async () => { await setLanguage(l); router.refresh(); })}
          className={
            "h-7 rounded-full px-2.5 text-[12px] font-extrabold transition-colors " +
            (l === lang ? "pick" : "text-muted-foreground hover:text-foreground")
          }
        >
          {SHORT[l]}
        </button>
      ))}
    </div>
  );
}

/** Picks one of the four looks. Applies it at once on the page, then saves it in a cookie for the server. */
export function ThemePicker({ theme, label, names }: { theme: Theme; label: string; names: Record<Theme, string> }) {
  const [current, setCurrent] = useState<Theme>(theme);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const pick = (t: Theme) => {
    const a = themeAttrs(t);
    const el = document.documentElement;
    el.classList.toggle("dark", a.className === "dark");
    if (a.dataTheme) el.dataset.theme = a.dataTheme;
    else delete el.dataset.theme;
    setCurrent(t);
    setOpen(false);
    void setTheme(t);
  };
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${label}: ${names[current]}`}
        title={label}
        className="grid h-9 w-9 place-items-center rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--border)] hover:bg-card"
      >
        <Swatch t={current} />
      </button>
      {open && (
        <div role="radiogroup" aria-label={label} className="glass-rail absolute right-0 top-[calc(100%+10px)] z-40 grid w-56 gap-1 rounded-[22px] p-1.5 [--glass-rail:var(--card-solid)]">
          {THEMES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={t === current}
              onClick={() => pick(t)}
              className={"flex h-11 items-center gap-3 rounded-full px-2.5 text-left text-[13.5px] font-bold " + (t === current ? "pick" : "hover:bg-muted")}
            >
              <Swatch t={t} />
              {names[t]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Swatch({ t }: { t: Theme }) {
  const [base, accent] = SWATCH[t];
  return (
    <span className="relative grid h-6 w-6 shrink-0 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/.15)]" style={{ background: base }} aria-hidden>
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />
    </span>
  );
}
