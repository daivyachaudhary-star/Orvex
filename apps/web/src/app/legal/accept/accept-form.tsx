"use client";
import { useActionState, type ReactNode } from "react";
import { acceptLegal } from "./actions";
import { Button } from "@/components/ui/button";

export function AcceptForm({
  next,
  termsLabel,
  businessLabel,
  labels,
}: {
  next: string;
  termsLabel: ReactNode;
  businessLabel: string;
  labels: { submit: string; required: string; error: string };
}) {
  const [state, action, pending] = useActionState(acceptLegal, { status: "idle" as const });
  const box = "mt-0.5 h-[18px] w-[18px] shrink-0 accent-[var(--accent)]";
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex gap-3 text-[15px] leading-relaxed">
        <input type="checkbox" name="terms" required className={box} />
        <span>{termsLabel}</span>
      </label>
      <label className="flex gap-3 text-[15px] leading-relaxed">
        <input type="checkbox" name="business" required className={box} />
        <span>{businessLabel}</span>
      </label>
      {state.status !== "idle" && (
        <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">
          {state.status === "required" ? labels.required : labels.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="justify-self-start">{labels.submit}</Button>
    </form>
  );
}
