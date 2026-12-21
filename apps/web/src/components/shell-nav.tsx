"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Building2, ChefHat, FlaskConical, History, Home, LogOut, Sun, MonitorSmartphone, NotebookPen, PanelLeftClose, PanelLeftOpen, Receipt, ShieldAlert, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { signOut } from "@/app/auth/actions";

export type NavKey = "home" | "today" | "activity" | "profile" | "menu" | "sales" | "simulate" | "decisions" | "chronos" | "risks";
type Item = { key: NavKey; href: string; label: string; short?: string };

const ICON: Record<NavKey, LucideIcon> = {
  home: Home,
  today: Sun,
  activity: History,
  profile: Building2,
  menu: ChefHat,
  sales: Receipt,
  simulate: FlaskConical,
  decisions: NotebookPen,
  chronos: Sparkles,
  risks: ShieldAlert,
};

/** A small pulsing dot on the item that was just clicked, until its page arrives. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className="nav-pending" aria-hidden /> : null;
}

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

/** Pill-shaped bar fixed at the bottom of the screen: the main places in the app, with labels. */
export function Dock({ items, label }: { items: Item[]; label: string }) {
  // Phones get short labels so all five fit without scrolling; wider screens get the full names.
  const path = usePathname();
  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-[calc(12px+env(safe-area-inset-bottom))] z-20 flex justify-center px-2 lg:hidden">
      <ul className="glass-rail flex w-full max-w-full [--glass-blur:22px] [--glass-rail:color-mix(in_srgb,var(--card-solid)_80%,transparent)] gap-0.5 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none] sm:w-auto">
        {items.map(({ key, href, label, short }) => {
          const Icon = ICON[key];
          const on = isActive(path, href);
          return (
            <li key={key} className="min-w-0 flex-1 sm:flex-none">
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-12 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10.5px] font-bold transition-colors sm:flex-row sm:gap-2 sm:px-4 sm:text-[13px]",
                  on ? "pick" : "text-foreground/85 hover:bg-muted",
                )}
              >
                <span className="relative"><Icon className="h-4 w-4" aria-hidden /><Pending /></span>
                <span className="max-w-full truncate whitespace-nowrap sm:hidden">{short ?? label}</span>
                <span className="hidden whitespace-nowrap sm:inline">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export type SideItem = Item & { hint: string };

/**
 * Floating sidebar of stacked cards (wide screens): icon, title and a short line about what is there.
 * Collapses to icons only; the choice is remembered in this browser. Phones use the bottom dock instead.
 * Cards are translucent without their own blur, so the column stays cheap to scroll.
 */
export function Sidebar({
  items,
  label,
  collapseLabel,
  expandLabel,
  signOutLabel,
  signOutAllLabel,
}: {
  items: SideItem[];
  label: string;
  collapseLabel: string;
  expandLabel: string;
  /** Shown only to a signed-in owner. */
  signOutLabel?: string;
  signOutAllLabel?: string;
}) {
  const path = usePathname();
  const [small, setSmall] = useState(false);
  useEffect(() => {
    setSmall(localStorage.getItem("sidebar") === "small");
  }, []);
  const toggle = () => {
    setSmall((v) => {
      localStorage.setItem("sidebar", v ? "big" : "small");
      return !v;
    });
  };
  return (
    <nav aria-label={label} className={cn("sticky top-5 hidden self-start lg:block", small ? "w-[68px]" : "w-[244px]")}>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
        {items.map(({ key, href, label, hint }) => {
          const Icon = ICON[key];
          const on = isActive(path, href);
          return (
            <li key={key} className="min-w-0">
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                title={small ? label : undefined}
                aria-label={small ? label : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-[18px] p-2.5 transition-colors",
                  on ? "pick" : "glass hover:bg-[var(--muted)]",
                )}
              >
                <span
                  className={cn(
                    "relative grid h-10 w-10 shrink-0 place-items-center rounded-[12px]",
                    on ? "bg-[color-mix(in_srgb,var(--pick-ink)_9%,transparent)]" : "bg-muted shadow-[inset_0_0_0_1px_var(--border)]",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                  <Pending />
                </span>
                {!small && (
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[14px] font-extrabold">{label}</span>
                    <span className={cn("mt-0.5 block truncate text-[12.5px] font-semibold", on ? "opacity-70" : "text-muted-foreground")}>{hint}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={toggle}
        aria-label={small ? expandLabel : collapseLabel}
        title={small ? expandLabel : collapseLabel}
        className="glass mt-2.5 grid h-10 w-full place-items-center rounded-[14px] text-muted-foreground hover:text-foreground"
      >
        {small ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
      </button>
      {signOutLabel && (
        <form action={signOut} className="mt-2.5">
          <button
            type="submit"
            title={small ? signOutLabel : undefined}
            aria-label={small ? signOutLabel : undefined}
            className={cn(
              "glass flex h-11 w-full items-center gap-3 rounded-[14px] text-[13.5px] font-extrabold text-muted-foreground hover:text-foreground",
              small ? "justify-center" : "px-3.5",
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden />
            {!small && <span className="truncate">{signOutLabel}</span>}
          </button>
        </form>
      )}
      {signOutAllLabel && (
        <form action={signOut} className="mt-1">
          <input type="hidden" name="scope" value="global" />
          <button
            type="submit"
            title={small ? signOutAllLabel : undefined}
            aria-label={small ? signOutAllLabel : undefined}
            className={cn(
              "flex h-9 w-full items-center gap-3 rounded-[12px] text-[12.5px] font-bold text-muted-foreground hover:bg-muted hover:text-foreground",
              small ? "justify-center" : "px-3.5",
            )}
          >
            <MonitorSmartphone className="h-4 w-4 shrink-0" aria-hidden />
            {!small && <span className="truncate">{signOutAllLabel}</span>}
          </button>
        </form>
      )}
    </nav>
  );
}

/** Log out in the top bar, for phones and tablets, where the sidebar is hidden. Opens a small menu: this device or all devices. */
export function SignOutButton({ label, allLabel, className }: { label: string; allLabel: string; className?: string }) {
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
  const item = "flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left text-[13px] font-bold hover:bg-muted";
  return (
    <div ref={wrap} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={label}
        aria-label={label}
        className="flex h-9 items-center gap-1.5 rounded-full bg-muted px-2.5 text-[12px] font-extrabold text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:text-foreground"
      >
        <LogOut className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">{label}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-30 grid w-[250px] gap-0.5 rounded-[18px] bg-[var(--card-solid)] p-1.5 shadow-[0_12px_32px_rgb(0_0_0/.25),inset_0_0_0_1px_var(--border)]">
          <form action={signOut}>
            <button type="submit" role="menuitem" className={item}>
              <LogOut className="h-4 w-4 shrink-0" aria-hidden />
              {label}
            </button>
          </form>
          <form action={signOut}>
            <input type="hidden" name="scope" value="global" />
            <button type="submit" role="menuitem" className={item}>
              <MonitorSmartphone className="h-4 w-4 shrink-0" aria-hidden />
              {allLabel}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
