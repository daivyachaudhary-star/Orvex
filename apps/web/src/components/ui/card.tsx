import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn("relative min-w-0 rounded-card bg-card p-5 shadow-[inset_0_0_0_1px_var(--border),var(--shadow-card)] sm:p-6", className)}
    />
  );
}

/** Dark card with the grid pattern, for the one most important thing on a page. */
export function HeroCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cn("hero-grid relative isolate overflow-hidden rounded-card p-6 sm:p-8", className)} />;
}

/** Splits a title into words that rise in one after another. */
export function RiseTitle({ text, className }: { text: string; className?: string }) {
  return (
    <h1 className={cn("rise", className)}>
      {text.split(" ").map((w, i) => (
        <span key={i} style={{ animationDelay: `${i * 45}ms` }}>
          {w}&nbsp;
        </span>
      ))}
    </h1>
  );
}
