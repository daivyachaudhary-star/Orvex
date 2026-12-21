"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** Tabs across the demo café: Today, Try a change, Decisions, Activity. */
export function SampleTabs({ items, label }: { items: Array<{ href: string; label: string }>; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto rounded-full bg-muted p-1 shadow-[inset_0_0_0_1px_var(--border)] [scrollbar-width:none]">
      {items.map((i) => {
        const on = i.href === "/sample" ? path === "/sample" : path === i.href || path.startsWith(i.href + "/");
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={cn("whitespace-nowrap rounded-full px-4 py-2 text-[13.5px] font-bold", on ? "pick" : "text-foreground/85 hover:bg-card")}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
