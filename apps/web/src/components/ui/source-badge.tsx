import type { Dict } from "@/i18n";
import { cn } from "@/lib/cn";

type Source = "verified" | "user_provided" | "default" | "simulated";

const STYLE: Record<Source, string> = {
  verified: "text-[var(--src-verified)] bg-[var(--src-verified-bg)]",
  user_provided: "text-[var(--src-user)] bg-[var(--src-user-bg)]",
  default: "text-[var(--src-default)] bg-[var(--src-default-bg)]",
  simulated: "text-[var(--src-simulated)] bg-[var(--src-simulated-bg)]",
};

/** Shown next to every number: where it came from. */
export function SourceBadge({ source, t, className }: { source: Source; t: Dict; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-bold", STYLE[source], className)}>
      {t.sources[source]}
    </span>
  );
}
