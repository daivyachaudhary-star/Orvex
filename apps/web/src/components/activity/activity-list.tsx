import { CalendarCheck, ChefHat, Trash2, ClipboardList, FlaskConical, NotebookPen, PencilLine, Tag, type LucideIcon } from "lucide-react";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { ActivityEvent, ActivityKind } from "@/lib/activity/types";
import { makeFormatter } from "@/lib/format";
import { makeFmt } from "@/lib/simulate/fmt";
import { longDate } from "@/lib/dates";
import { formatDay } from "@/lib/sales/labels";
import { SourceBadge } from "@/components/ui/source-badge";

export const ACTIVITY_ICON: Record<ActivityKind, LucideIcon> = {
  fact_edited: PencilLine,
  menu_saved: ChefHat,
  price_changed: Tag,
  simulation_run: FlaskConical,
  decision_recorded: NotebookPen,
  check_in_recorded: CalendarCheck,
  sales_saved: ClipboardList,
  sales_deleted: Trash2,
};

/** One event as a sentence in the owner's language. Values come from the event; nothing is recalculated. */
export function activityText(t: Dict, lang: Lang, currency: string, e: ActivityEvent): string {
  const a = t.activity.text;
  const f = makeFmt(lang, currency);
  const pf = makeFormatter(t, lang, currency);
  const d = e.detail;
  const fact = (key: string, value: unknown) => {
    try {
      return value == null ? "–" : pf.formatFact({ key, value });
    } catch {
      return typeof value === "number" ? f.num(value, 2) : "–";
    }
  };
  switch (d.kind) {
    case "fact_edited": {
      const name = t.profile.facts[d.key] ?? d.key;
      return d.from == null ? fill(a.factSet, { name, to: fact(d.key, d.to) }) : fill(a.factEdited, { name, from: fact(d.key, d.from), to: fact(d.key, d.to) });
    }
    case "menu_saved":
      return [d.added.length ? fill(a.menuAdded, { items: d.added.join(", ") }) : "", d.removed.length ? fill(a.menuRemoved, { items: d.removed.join(", ") }) : ""].filter(Boolean).join(" · ");
    case "price_changed":
      if (d.to == null) return fill(a.priceRemoved, { item: d.item });
      if (d.from == null) return fill(a.priceSet, { item: d.item, to: f.money(d.to) });
      return fill(a.price, { item: d.item, from: f.money(d.from), to: f.money(d.to) });
    case "simulation_run":
      return d.profit ? fill(a.sim, { name: d.name, p50: f.money(d.profit.p50, true), low: f.money(d.profit.p10, true), high: f.money(d.profit.p90, true) }) : fill(a.simNoProfit, { name: d.name });
    case "decision_recorded":
      return fill(a.decision, { title: d.title, date: longDate(lang, d.checkInOn) });
    case "check_in_recorded":
      return fill(a.checkIn, { title: d.title, inside: d.inside, total: d.total });
    case "sales_saved":
      return d.via === "csv"
        ? fill(a.salesCsv, { rows: d.rows, first: formatDay(t, lang, d.days[0] ?? ""), last: formatDay(t, lang, d.days.at(-1) ?? "") })
        : fill(a.salesDay, { day: formatDay(t, lang, d.days[0] ?? "") });
    case "sales_deleted":
      return d.first && d.last ? fill(a.salesDeleted, { rows: d.rows, first: formatDay(t, lang, d.first), last: formatDay(t, lang, d.last) }) : a.salesDeletedEmpty;
  }
}

export const when = (lang: Lang, iso: string) =>
  new Date(iso).toLocaleString(LOCALE[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Tallinn" });

export function ActivityList({ t, lang, currency, events, compact = false }: { t: Dict; lang: Lang; currency: string; events: ActivityEvent[]; compact?: boolean }) {
  return (
    <ol className="grid gap-1">
      {events.map((e) => {
        const Icon = ACTIVITY_ICON[e.kind] ?? PencilLine;
        return (
          <li key={e.id} className="flex items-start gap-3 rounded-[14px] px-1 py-2">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-muted shadow-[inset_0_0_0_1px_var(--border)]">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold leading-snug">{activityText(t, lang, currency, e)}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                <time dateTime={e.createdAt}>{when(lang, e.createdAt)}</time>
                {!compact && <SourceBadge source={e.source} t={t} className="h-5 px-2 text-[11px]" />}
                {e.actor === "chronos" && <span className="font-bold text-accent-ink">{t.activity.byChronos}</span>}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
