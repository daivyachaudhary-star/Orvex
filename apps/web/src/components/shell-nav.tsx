"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ChefHat, FlaskConical, Home, NotebookPen, Receipt, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export type NavKey = "home" | "profile" | "menu" | "sales" | "simulate" | "decisions" | "chronos";
type Item = { key: NavKey; href: string; label: string; short?: string };

const ICON: Record<NavKey, LucideIcon> = {
  home: Home,
  profile: Building2,
  menu: ChefHat,
  sales: Receipt,
  simulate: FlaskConical,
  decisions: NotebookPen,
  chronos: Sparkles,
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
    <nav aria-label={label} className="fixed inset-x-0 bottom-[calc(12px+env(safe-area-inset-bottom))] z-20 flex justify-center px-2">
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

/** Narrow icon rail on the left edge of the frame (wide screens only). Every link is also reachable elsewhere. */
export function Rail({ items, label }: { items: Item[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="absolute -left-7 top-28 z-10 hidden xl:block">
      <ul className="glass-rail flex flex-col gap-1.5 rounded-full p-1.5">
        {items.map(({ key, href, label }) => {
          const Icon = ICON[key];
          const on = isActive(path, href);
          return (
            <li key={key}>
              <Link
                href={href}
                title={label}
                aria-label={label}
                aria-current={on ? "page" : undefined}
                className={cn("grid h-11 w-11 place-items-center rounded-full transition-colors", on ? "pick" : "text-foreground/80 hover:bg-muted")}
              >
                <span className="relative"><Icon className="h-[18px] w-[18px]" aria-hidden /><Pending /></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
