"use client";
import { useState, useTransition, type ReactNode } from "react";
import { fill, type Dict } from "@/i18n";
import { Button } from "@/components/ui/button";
import { submitReviewAction } from "@/app/company/actions";
import { StarPicker } from "./stars";

export const textareaClass =
  "w-full rounded-[14px] border-0 bg-muted px-3.5 py-2.5 text-[15px] font-medium text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--ring),0_0_0_3px_color-mix(in_srgb,var(--ring)_22%,transparent)]";

/**
 * Rate Orvex and leave a comment. On the profile page and in the card that asks every few days.
 * compact: the comment box opens only once a rating is picked, so the card stays small on a phone.
 */
export function ReviewForm({ c, rating: before = null, body = "", compact = false, extra, onSaved }: { c: Dict["company"]; rating?: number | null; body?: string; compact?: boolean; extra?: ReactNode; onSaved?: () => void }) {
  const [rating, setRating] = useState<number | null>(before);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saved, setSaved] = useState(before !== null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        start(async () => {
          const r = await submitReviewAction(form).catch(() => ({ ok: false, error: "failed" }) as const);
          setMsg(r.ok ? { ok: true, text: c.box.thanks } : { ok: false, text: r.error === "invalid" ? c.invalidReview : r.error === "sample" ? c.sampleSave : c.failed });
          if (r.ok) {
            setSaved(true);
            onSaved?.();
          }
        });
      }}
    >
      <StarPicker legend={c.ratingLabel} labels={[1, 2, 3, 4, 5].map((n) => fill(c.stars, { n }))} value={rating} onChange={setRating} />
      {(!compact || rating !== null) && (
        <label className="grid gap-1.5 text-[13px] font-bold text-muted-foreground">
          {c.box.comment}
          <textarea name="body" rows={3} maxLength={2000} defaultValue={body} className={textareaClass} />
        </label>
      )}
      {msg && <p role="status" className={msg.ok ? "text-[14px] font-bold text-[var(--src-verified)]" : "text-[14px] font-bold text-[var(--chart-loss)]"}>{msg.text}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={pending || rating === null}>{saved ? c.box.update : c.box.send}</Button>
        {extra}
      </div>
    </form>
  );
}
