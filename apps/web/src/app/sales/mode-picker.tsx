"use client";
import { useState, useTransition } from "react";
import type { Dict } from "@/i18n";
import { Segmented } from "@/components/ui/segmented";
import type { EntryMode } from "@/lib/sales/mode";
import { setModeAction } from "./actions";

export function ModePicker({ t, mode }: { t: Dict; mode: EntryMode }) {
  const [value, setValue] = useState(mode);
  const [saved, setSaved] = useState(false);
  const [, start] = useTransition();
  return (
    <div className="grid gap-2">
      <p className="text-[13px] font-bold text-muted-foreground">{t.sales.settings}</p>
      <div><Segmented<EntryMode>
        label={t.sales.settings}
        value={value}
        options={(["end_of_day", "per_sale"] as const).map((v) => ({ value: v, label: t.sales.modes[v]! }))}
        onChange={(v) => { setValue(v); setSaved(false); start(async () => { const r = await setModeAction(v); setSaved(r.ok); }); }}
      /></div>
      <p className="text-[12.5px] text-muted-foreground">{t.sales.modeHelp[value]}{saved ? ` ${t.sales.modeSaved}` : ""}</p>
    </div>
  );
}
