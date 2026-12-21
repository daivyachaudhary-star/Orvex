"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import { MENU_PRESETS } from "@/lib/sales/presets";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { MenuPhotoImport } from "@/components/menu-photo-import";

export interface MenuDraftItem {
  id?: string;
  name: string;
  /** Text as typed, so "3,50" survives until saved. */
  price: string;
  /** Ingredient cost of one, as typed. Optional. */
  cost: string;
  madeAhead: boolean;
  category: string | null;
}

export const parsePrice = (s: string): number | null | "bad" => {
  if (s.trim() === "") return null;
  const n = Number(s.replace(/\s/g, "").replace(",", ".").replace("€", ""));
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? n : "bad";
};

/** Every item needs a price: returns the names of the ones without a usable one. */
export const missingPrices = (items: MenuDraftItem[]) => items.filter((i) => { const p = parsePrice(i.price); return p === null || p === "bad" || p === 0; }).map((i) => i.name.trim());

/** Checks a draft list before saving: a message, or null when it can be saved. */
export function menuProblem(t: Dict, items: MenuDraftItem[]): string | null {
  if (items.some((i) => !i.name.trim() || parsePrice(i.price) === "bad" || parsePrice(i.cost) === "bad")) return t.menu.invalid;
  const missing = missingPrices(items);
  return missing.length ? fill(t.menu.priceNeeded, { names: missing.slice(0, 5).join(", ") + (missing.length > 5 ? " …" : "") }) : null;
}

/** The list as the save action takes it. Call only after menuProblem returned null. */
export const toMenuItems = (items: MenuDraftItem[]) =>
  items.map((i) => ({ ...(i.id ? { id: i.id } : {}), name: i.name.trim(), unitPrice: parsePrice(i.price) as number, unitCost: parsePrice(i.cost) as number | null, madeAhead: i.madeAhead, category: i.category }));

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Build or edit a product list. Used in sign-up and on the menu page. */
export function MenuEditor({ t, items, onChange, currencySymbol }: { t: Dict; items: MenuDraftItem[]; onChange: (items: MenuDraftItem[]) => void; currencySymbol: string }) {
  const m = t.menu;
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [madeAhead, setMadeAhead] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const has = (n: string) => items.some((i) => same(i.name, n));
  /** Moves the cursor to a row's price box, so an item added without a price gets one straight away. */
  const focusPrice = (index: number) => requestAnimationFrame(() => document.getElementById(`menu-row-price-${index}`)?.focus());
  const add = (item: MenuDraftItem): boolean => {
    if (!item.name.trim()) return false;
    if (has(item.name)) return setErr(fill(m.duplicate, { name: item.name.trim() })), false;
    const p = parsePrice(item.price);
    setErr(p === null || p === 0 ? fill(m.addPrice, { name: item.name.trim() }) : null);
    onChange([...items, { ...item, name: item.name.trim() }]);
    if (p === null || p === 0) focusPrice(items.length);
    return true;
  };
  const update = (i: number, patch: Partial<MenuDraftItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const addMany = (more: MenuDraftItem[]) => {
    const next = [...items];
    for (const it of more) if (it.name.trim() && !next.some((x) => same(x.name, it.name))) next.push({ ...it, name: it.name.trim() });
    setErr(null);
    onChange(next);
  };

  return (
    <div className="grid gap-5">
      <MenuPhotoImport t={t} existing={items} onAdd={addMany} currencySymbol={currencySymbol} />
      <div>
        <Label>{m.quickAdd}</Label>
        <div className="flex flex-wrap gap-2">
          {MENU_PRESETS.map((p) => {
            const label = m.presets[p.key]!;
            const on = has(label);
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={on}
                onClick={() => (on ? onChange(items.filter((i) => !same(i.name, label))) : add({ name: label, price: "", cost: "", madeAhead: p.madeAhead, category: p.category }))}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] font-bold transition-colors",
                  on ? "bg-accent text-on-accent" : "bg-muted text-foreground hover:bg-accent-soft",
                )}
              >
                {on ? <X className="h-3.5 w-3.5" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <form
        className="grid gap-3 rounded-[14px] bg-muted/60 p-3 sm:grid-cols-[1.6fr_1fr_1fr_auto_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const p = parsePrice(price);
          if (p === "bad" || parsePrice(cost) === "bad") return setErr(m.invalid);
          if (!name.trim()) return setErr(m.nameFirst), document.getElementById("menu-name")?.focus();
          // A missing price doesn't block adding: the row shows "Price needed" in red, and saving asks for it.
          if (!add({ name, price, cost, madeAhead, category: null })) return;
          setName("");
          setPrice("");
          setCost("");
        }}
      >
        <div>
          <Label htmlFor="menu-name">{m.addOwn}</Label>
          <Input id="menu-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={m.namePlaceholder} maxLength={80} />
        </div>
        <div>
          <Label htmlFor="menu-price">{m.price}</Label>
          <Input id="menu-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={`3,50 ${currencySymbol}`} />
        </div>
        <div>
          <Label htmlFor="menu-cost">{m.cost}</Label>
          <Input id="menu-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder={`1,10 ${currencySymbol}`} />
        </div>
        <label className="flex h-[42px] items-center gap-2 text-[14px] font-semibold">
          <input type="checkbox" checked={madeAhead} onChange={(e) => setMadeAhead(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
          {m.madeAhead}
        </label>
        <Button type="submit">
          <Plus className="h-4 w-4" aria-hidden /> {m.add}
        </Button>
      </form>
      <p className="-mt-3 text-[12.5px] text-muted-foreground">{m.costHelp} {m.madeAheadHelp}</p>
      {err && <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">{err}</p>}

      {items.length === 0 ? (
        <p className="text-muted-foreground">{m.empty}</p>
      ) : (
        <ul className="divide-y divide-border rounded-[14px] shadow-[inset_0_0_0_1px_var(--border)]">
          {items.map((it, i) => (
            <li key={it.id ?? `new-${i}-${it.name}`} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 px-3 py-2.5 sm:grid-cols-[1.6fr_1fr_1fr_auto_auto]">
              <Input aria-label={m.name} value={it.name} onChange={(e) => update(i, { name: e.target.value })} maxLength={80} className="col-span-2 h-9 sm:col-span-1" />
              {(() => {
                const p = parsePrice(it.price);
                const bad = p === null || p === "bad" || p === 0;
                return (
                  <Input
                    id={`menu-row-price-${i}`}
                    aria-label={`${m.price}: ${it.name}`}
                    aria-invalid={bad || undefined}
                    inputMode="decimal"
                    value={it.price}
                    onChange={(e) => update(i, { price: e.target.value })}
                    placeholder={bad ? m.pricePlaceholder : currencySymbol}
                    className={cn("col-start-1 h-9 sm:col-start-auto", bad && "shadow-[inset_0_0_0_2px_var(--chart-loss)] placeholder:font-bold placeholder:text-[var(--chart-loss)]")}
                  />
                );
              })()}
              <Input aria-label={`${m.cost}: ${it.name}`} inputMode="decimal" value={it.cost} onChange={(e) => update(i, { cost: e.target.value })} placeholder={m.costPlaceholder} className="h-9" />
              <label className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground">
                <input type="checkbox" checked={it.madeAhead} onChange={(e) => update(i, { madeAhead: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                {it.madeAhead ? m.madeAhead : m.madeToOrder}
              </label>
              <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="row-start-1 col-start-3 grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted sm:row-start-auto sm:col-start-auto" aria-label={`${m.remove} ${it.name}`}>
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
