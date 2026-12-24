import Link from "next/link";
import type { ReactNode } from "react";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import { cn } from "@/lib/cn";
import { LIST_LIMIT, type CompanyData } from "@/lib/company/types";
import { Card, HeroCard } from "@/components/ui/card";
import { ColumnChart } from "./column-chart";
import { ManualReviewForm, MoneyForm, RemoveButton } from "./forms";
import { Stars } from "./stars";

function Badge({ kind, c }: { kind: "live" | "entered" | "none"; c: Dict["company"] }) {
  const style = {
    live: "text-[var(--src-verified)] bg-[var(--src-verified-bg)]",
    entered: "text-[var(--src-user)] bg-[var(--src-user-bg)]",
    none: "text-[var(--src-default)] bg-[var(--src-default-bg)]",
  }[kind];
  return <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-bold", style)}>{kind === "live" ? c.live : kind === "entered" ? c.entered : c.notConnected}</span>;
}

function Tile({ label, value, hint, badge }: { label: string; value: string; hint: string; badge?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-1 p-4 sm:p-5">
      <span className="text-[13px] font-bold text-muted-foreground">{label}</span>
      <span className="text-[28px] font-extrabold leading-tight tracking-[-0.03em]">{value}</span>
      <span className="text-[13px] text-muted-foreground">{hint}</span>
      {badge && <span className="mt-auto pt-2">{badge}</span>}
    </Card>
  );
}

export function CompanyView({ t, lang, data }: { t: Dict; lang: Lang; data: CompanyData }) {
  const c = t.company;
  const { company, overview: o, money, reviews } = data;
  const locale = LOCALE[lang];
  const num = (n: number) => n.toLocaleString(locale);
  const eur = (n: number) => n.toLocaleString(locale, { style: "currency", currency: company.currency, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  const date = (iso: string, f: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { ...f, timeZone: "UTC" });
  const day = (iso: string) => date(iso, { day: "numeric", month: "short", year: "numeric" });
  const u = o.users;
  const month = o.money.byMonth.at(-1)!;
  // With no entries at all, a zero would look like a measured result.
  const has = o.money.entries > 0;
  const cash = (now: number, all: number) => ({ value: has ? eur(now) : "–", hint: has ? fill(c.allTime, { v: eur(all) }) : c.noMoney, badge: <Badge kind="entered" c={c} /> });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {data.sample && <p role="note" className="rounded-[14px] px-4 py-3 text-[14px] font-bold text-[var(--src-default)] [background:linear-gradient(var(--src-default-bg),var(--src-default-bg)),var(--card-solid)]">{c.sample}</p>}
      <HeroCard>
        <h1 className="text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{fill(c.title, { name: company.name })}</h1>
        <p className="mt-3 text-[15px] text-[var(--hero-muted)]">{c.subtitle}</p>
        {data.all.length > 1 && (
          <nav aria-label={c.switchTo} className="mt-4 flex flex-wrap gap-2">
            {data.all.map((x) => (
              <Link key={x.id} href={`/company?c=${x.id}`} aria-current={x.id === company.id ? "page" : undefined} className={cn("rounded-full px-4 py-2 text-[13.5px] font-bold", x.id === company.id ? "pick" : "shadow-[inset_0_0_0_1px_var(--hero-rim)]")}>{x.name}</Link>
            ))}
          </nav>
        )}
      </HeroCard>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Tile label={c.users} value={u ? num(u.total) : "–"} hint={u ? fill(c.usersHint, { n: num(u.new30) }) : c.noSource} badge={<Badge kind={u ? "live" : "none"} c={c} />} />
        <Tile label={c.revenue} {...cash(month.in, o.money.totalIn)} />
        <Tile label={c.costs} {...cash(month.out, o.money.totalOut)} />
        <Tile label={c.profit} {...cash(month.in - month.out, o.money.totalIn - o.money.totalOut)} />
        <Tile label={c.rating} value={o.reviews.average === null ? "–" : fill(c.stars, { n: num(Number(o.reviews.average)) })} hint={o.reviews.count ? fill(c.ratingHint, { n: num(o.reviews.count) }) : c.noReviews} />
        {u && <Tile label={c.activeWeek} value={num(u.active7)} hint={`${c.activeMonth}: ${num(u.active30)}`} badge={<Badge kind="live" c={c} />} />}
      </div>
      <p className="px-1 text-[13px] text-foreground">{c.moneyNote}</p>

      <div className="grid gap-4 lg:grid-cols-2">
        {u && (
          <Card>
            <ColumnChart title={c.signups} badge={<Badge kind="live" c={c} />} series={[{ name: c.number, color: "var(--accent)" }]} format={num} axis={num} tableLabel={c.showTable} firstColumn={c.week}
              points={u.byWeek.map((w) => ({ label: `${c.week} ${day(w.week)}`, short: date(w.week, { day: "numeric", month: "numeric" }), values: [w.n] }))} />
          </Card>
        )}
        <Card>
          <ColumnChart title={c.moneyChart} badge={<Badge kind="entered" c={c} />} format={eur} axis={num} tableLabel={c.showTable} firstColumn={c.month}
            series={[{ name: c.in, color: "var(--accent)" }, { name: c.out, color: "color-mix(in srgb, var(--foreground) 45%, transparent)" }]}
            points={o.money.byMonth.map((m) => ({ label: date(m.month, { month: "long", year: "numeric" }), short: date(m.month, { month: "short" }), values: [m.in, m.out] }))} />
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-[15px] font-extrabold">{c.money}</h2>
          <MoneyForm c={c} companyId={company.id} today={o.today} currency={company.currency} />
          {money.length > 0 && (
            <ul className="mt-5 divide-y divide-border border-t border-border">
              {money.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14.5px] font-semibold">{m.label}</span>
                    <span className="block text-[12.5px] text-muted-foreground">{m.direction === "in" ? c.in : c.out} · {day(m.day)}</span>
                  </span>
                  <span className="whitespace-nowrap text-[15px] font-bold tabular-nums">{m.direction === "in" ? "+" : "−"}{eur(m.amount)}</span>
                  <RemoveButton c={c} kind="money" id={m.id} what={`${m.label}, ${eur(m.amount)}`} />
                </li>
              ))}
            </ul>
          )}
          {money.length >= LIST_LIMIT && <p className="mt-2 text-[12.5px] text-muted-foreground">{fill(c.latest, { n: LIST_LIMIT })}</p>}
        </Card>

        <Card>
          <h2 className="mb-3 text-[15px] font-extrabold">{c.reviews}</h2>
          {reviews.length === 0 ? <p className="mb-4 text-[14px] text-muted-foreground">{c.noReviews}</p> : (
            <ul className="mb-4 divide-y divide-border">
              {reviews.map((r) => (
                <li key={r.id} className="flex items-start gap-3 py-3 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Stars rating={r.rating} label={fill(c.stars, { n: r.rating })} />
                      {r.authorName && <span className="break-words text-[14px] font-bold">{r.authorName}</span>}
                    </div>
                    {r.body && <p className="mt-1 whitespace-pre-line break-words text-[14.5px]">{r.body}</p>}
                    <p className="mt-1 text-[12.5px] text-muted-foreground">{r.origin === "app" ? c.fromApp : c.byHand} · {day(r.createdOn)}</p>
                  </div>
                  {r.origin === "manual" && <RemoveButton c={c} kind="review" id={r.id} what={r.authorName ?? fill(c.stars, { n: r.rating })} />}
                </li>
              ))}
            </ul>
          )}
          {reviews.length >= LIST_LIMIT && <p className="mb-3 text-[12.5px] text-muted-foreground">{fill(c.latest, { n: LIST_LIMIT })}</p>}
          <ManualReviewForm c={c} companyId={company.id} />
        </Card>
      </div>

      {u && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-extrabold">{c.newest}</h2>
            <span className="text-[13px] font-semibold">{c.setUp}: {num(u.setUp)} / {num(u.total)}</span>
          </div>
          {u.recent.length === 0 ? <p className="text-[14px] text-muted-foreground">{c.noUsers}</p> : (
            <ul className="divide-y divide-border">
              {u.recent.map((r, i) => (
                <li key={i} className="grid gap-1 py-2.5 text-[14px] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                  <span className="min-w-0 break-words font-semibold">{r.name ?? c.noName}{r.status && <span className="ml-2 inline-block rounded-full bg-muted px-2 py-0.5 text-[12px] font-bold">{c.status[r.status]}</span>}</span>
                  <span className="text-[13px] text-muted-foreground">{c.joined}: {day(r.joined)} · {c.lastActive}: {r.lastActive ? day(r.lastActive) : c.never}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12.5px] text-muted-foreground">{c.activeNote}</p>
        </Card>
      )}
    </div>
  );
}
