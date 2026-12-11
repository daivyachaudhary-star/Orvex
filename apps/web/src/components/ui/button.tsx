import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "ghost" | "link";

export const buttonClass = (variant: Variant = "primary", extra?: string) =>
  cn(
    "inline-flex items-center justify-center gap-2 text-[14.5px] font-bold transition-colors disabled:opacity-50 disabled:pointer-events-none",
    variant === "primary" && "h-11 px-5 rounded-control bg-accent text-on-accent shadow-[inset_0_-1px_0_rgb(0_0_0/.18)] hover:bg-accent-strong",
    variant === "ghost" && "h-11 px-5 rounded-control bg-card text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)] hover:bg-muted",
    variant === "link" && "rounded-md text-[13.5px] text-accent-ink hover:underline underline-offset-[3px]",
    extra,
  );

export function Button({ variant, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...props} className={buttonClass(variant, className)} />;
}
