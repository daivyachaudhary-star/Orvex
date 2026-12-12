"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, PencilLine, Store } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The business-name question as a pill button that opens into a pill-shaped input with a round arrow
 * button. The arrow (or Enter) calls onDone, which reveals the rest of the step.
 * Opens straight away when a name is already filled in (e.g. after going back).
 */
export function NamePill({
  value,
  onChange,
  onDone,
  label,
  cta,
  placeholder,
  next,
}: {
  value: string;
  onChange: (v: string) => void;
  onDone: () => void;
  label: string;
  cta: string;
  placeholder: string;
  next: string;
}) {
  const [open, setOpen] = useState(Boolean(value));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  return (
    <div className="flex min-h-[52px] items-center justify-center">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="pick name-pill-in inline-flex h-12 items-center gap-2.5 rounded-full px-6 text-[15px] font-bold">
          <PencilLine className="h-4 w-4" aria-hidden />
          {cta}
        </button>
      ) : (
        <div className="name-pill-open flex w-full max-w-md items-center gap-2.5">
          <label className="pick flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full px-4 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--ring)]">
            <Store className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
            <span className="sr-only">{label}</span>
            <input
              ref={input}
              id="name"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onDone();
                }
              }}
              placeholder={placeholder}
              maxLength={120}
              autoComplete="organization"
              className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none placeholder:text-[color-mix(in_srgb,currentColor_45%,transparent)] focus-visible:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onDone}
            disabled={!value.trim()}
            aria-label={next}
            className={cn("pick grid h-11 w-11 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-40")}
          >
            <ArrowRight className="h-4.5 w-4.5" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
