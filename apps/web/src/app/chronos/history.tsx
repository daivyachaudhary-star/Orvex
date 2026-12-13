"use client";
import Link from "next/link";
import { useState } from "react";
import { MessageSquare, Trash2 } from "lucide-react";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { ChatSummary } from "@/lib/store/types";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";

const SHOWN = 12;

/** The owner's saved CHRONOS conversations: open one to read it again and carry on, or delete it. */
export function History({
  t,
  lang,
  chats,
  activeId,
  onDelete,
  onNew,
  showTitle = true,
}: {
  t: Dict;
  lang: Lang;
  chats: ChatSummary[];
  activeId: string | null;
  onDelete: (id: string) => Promise<boolean>;
  onNew: () => void;
  /** Off where the title is already shown around the list (the phone fold). */
  showTitle?: boolean;
}) {
  const h = t.chronos.history;
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const when = (iso: string) => {
    const d = new Date(iso);
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay
      ? d.toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" });
  };
  const shown = all ? chats : chats.slice(0, SHOWN);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {showTitle && <h2 className="text-[15px] font-extrabold">{h.title}</h2>}
        {activeId && (
          <button type="button" onClick={onNew} className="text-[13px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
            {t.chronos.clear}
          </button>
        )}
      </div>
      {chats.length === 0 ? (
        <p className="text-[13.5px] leading-snug text-muted-foreground">{h.empty}</p>
      ) : (
        <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
          {shown.map((c) => (
            <li key={c.id} className="min-w-0">
              {asking === c.id ? (
                <div role="group" className="grid gap-2 rounded-[12px] bg-[var(--src-default-bg)] p-3 text-[13px]">
                  <p className="font-semibold">{h.deleteAsk}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        const ok = await onDelete(c.id).catch(() => false);
                        setBusy(false);
                        setAsking(null);
                        setFailed(ok ? null : c.id);
                      }}
                      className={buttonClass("primary", "h-8 px-3.5 text-[13px] disabled:opacity-60")}
                    >
                      {h.deleteYes}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setAsking(null)} className={buttonClass("ghost", "h-8 px-3.5 text-[13px]")}>
                      {h.deleteNo}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={cn(
                    "group flex items-center gap-1 rounded-[12px] transition-colors",
                    c.id === activeId ? "bg-[var(--accent-soft)]" : "hover:bg-muted",
                  )}
                >
                  <Link
                    href={`/chronos?chat=${encodeURIComponent(c.id)}`}
                    aria-current={c.id === activeId ? "page" : undefined}
                    className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2"
                  >
                    <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block truncate text-[13.5px] font-semibold", c.id === activeId && "text-accent-ink")}>{c.title}</span>
                      <span className="block text-[12px] text-muted-foreground">{c.id === activeId ? h.current : when(c.updatedAt)}</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setFailed(null);
                      setAsking(c.id);
                    }}
                    aria-label={`${h.delete}: ${c.title}`}
                    title={h.delete}
                    className="mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--src-default-bg)] hover:text-[var(--src-default)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              )}
              {failed === c.id && (
                <p role="alert" className="px-3 pt-1 text-[12.5px] font-semibold text-[var(--src-default)]">
                  {h.deleteFailed}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {!all && chats.length > SHOWN && (
        <button type="button" onClick={() => setAll(true)} className="justify-self-start text-[13px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
          {fill(h.more, { n: chats.length })}
        </button>
      )}
    </div>
  );
}
