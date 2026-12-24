"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import type { Dict } from "@/i18n";
import { buttonClass } from "@/components/ui/button";
import { shouldAskForReviewAction } from "@/app/company/actions";
import { dueInBrowser, mayAskOn, nextAsk, readAsk } from "@/lib/company/ask";
import { ReviewForm } from "./review-form";

const KEY = "review-ask";

/**
 * A small card in the corner that asks for a review every 4 days, until the user leaves one or says
 * "don't ask again". It never covers the page or takes focus. The timing is remembered in this browser.
 */
export function ReviewAsk({ c }: { c: Dict["company"] }) {
  const path = usePathname();
  const allowed = mayAskOn(path);
  const [state, setState] = useState<"closed" | "open" | "thanks">("closed");

  useEffect(() => {
    if (!allowed || !dueInBrowser(readAsk(localStorage.getItem(KEY)), Date.now())) return;
    let stop = false;
    const timer = setTimeout(async () => {
      const ask = await shouldAskForReviewAction().catch(() => null);
      // null: no answer (offline, or the page was being left). Nothing is remembered, so the next page tries again.
      if (stop || ask === null) return;
      // Shown: ask again in 4 days, whatever they do with it. Not the right moment: look again tomorrow.
      localStorage.setItem(KEY, nextAsk(Date.now(), ask ? undefined : 1));
      if (ask) setState("open");
    }, 3000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [allowed]);

  if (state === "closed" || !allowed) return null;
  const never = () => {
    localStorage.setItem(KEY, "never");
    setState("closed");
  };
  return (
    <section
      aria-labelledby="review-ask-title"
      className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-20 rounded-[22px] bg-[var(--card-solid)] p-5 shadow-[0_16px_40px_rgb(0_0_0/.28),inset_0_0_0_1px_var(--border-strong)] sm:left-auto sm:right-5 sm:w-[380px] lg:bottom-5"
    >
      <button type="button" onClick={() => setState("closed")} aria-label={c.box.later} title={c.box.later} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="h-4 w-4" aria-hidden />
      </button>
      <h2 id="review-ask-title" className="pr-9 text-[16px] font-extrabold">{c.box.title}</h2>
      {state === "thanks" ? (
        <p role="status" className="mt-2 text-[14px] font-bold text-[var(--src-verified)]">{c.box.thanks}</p>
      ) : (
        <>
          <p className="mb-3 mt-1 text-[13px] text-muted-foreground">{c.box.help}</p>
          <ReviewForm c={c} compact onSaved={() => setState("thanks")} extra={<button type="button" onClick={never} className={buttonClass("link")}>{c.box.never}</button>} />
        </>
      )}
    </section>
  );
}
