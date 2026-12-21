"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dict } from "@/i18n";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MenuEditor, menuProblem, toMenuItems, type MenuDraftItem } from "@/components/menu-editor";
import { saveMenuAction } from "./actions";
import { toDraft } from "./draft";


export function MenuPageEditor({ t, initial, currencySymbol }: { t: Dict; initial: MenuDraftItem[]; currencySymbol: string }) {
  const [items, setItems] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function save() {
    const problem = menuProblem(t, items);
    if (problem) return setMsg({ ok: false, text: problem });
    start(async () => {
      const res = await saveMenuAction(toMenuItems(items));
      if (res.ok) {
        setItems(res.menu.map(toDraft));
        setMsg({ ok: true, text: t.menu.saved });
        router.refresh();
      } else setMsg({ ok: false, text: res.error === "duplicate" ? t.menu.invalid : res.error === "invalid" ? t.menu.invalid : t.menu.error });
    });
  }

  return (
    <Card>
      <MenuEditor t={t} items={items} onChange={(x) => { setItems(x); setMsg(null); }} currencySymbol={currencySymbol} />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={pending}>{pending ? t.sales.entry.saving : t.menu.save}</Button>
        {msg && <p role="status" className={msg.ok ? "text-[14px] font-bold text-[var(--src-verified)]" : "text-[14px] font-semibold text-[var(--src-default)]"}>{msg.text}</p>}
      </div>
    </Card>
  );
}
