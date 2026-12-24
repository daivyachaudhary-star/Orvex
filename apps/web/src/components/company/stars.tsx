import { Star } from "lucide-react";
import { cn } from "@/lib/cn";

const N = [1, 2, 3, 4, 5];

/** A rating, read-only. */
export function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex gap-0.5">
      {N.map((n) => (
        <Star key={n} aria-hidden className={cn("h-4 w-4", n <= rating ? "fill-current text-accent-ink" : "text-muted-foreground/50")} />
      ))}
    </span>
  );
}

/** Pick 1 to 5. Native radio buttons, so arrow keys and screen readers work. */
export function StarPicker({ legend, labels, value, onChange }: { legend: string; labels: string[]; value: number | null; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-[13px] font-bold text-muted-foreground">{legend}</legend>
      <div className="flex gap-0.5">
        {N.map((n) => (
          <label key={n} className="cursor-pointer rounded-[10px] p-1.5 hover:bg-muted has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ring)]">
            <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} aria-label={labels[n - 1]} className="sr-only" />
            <Star aria-hidden className={cn("h-7 w-7", value !== null && n <= value ? "fill-current text-accent-ink" : "text-muted-foreground")} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
