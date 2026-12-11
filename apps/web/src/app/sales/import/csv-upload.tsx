"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { fill, type Dict } from "@/i18n";
import { Card } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { checkCsvAction, importCsvAction, type CheckCsvResult } from "../actions";

const EXAMPLE = `date;product;sold;leftover
11.12.2026;Cinnamon bun;24;3
11.12.2026;Latte;61;
12.12.2026;Cinnamon bun;31;0`;

export function CsvUpload({ t }: { t: Dict }) {
  const u = t.sales.upload;
  const [text, setText] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckCsvResult | null>(null);
  const [done, setDone] = useState<{ imported: number; created: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function onFile(f: File | undefined) {
    setCheck(null); setDone(null); setError(null);
    if (!f) return;
    if (f.size > 2_000_000) return setError(u.tooBig);
    const content = await f.text();
    setText(content);
    start(async () => {
      const r = await checkCsvAction(content);
      setCheck(r);
      if (!r.ok && r.error === "too_big") setError(u.tooBig);
    });
  }

  function doImport() {
    if (!text) return;
    start(async () => {
      const r = await importCsvAction(text);
      if (r.ok) { setDone(r); setCheck(null); }
      else setError(u.error);
    });
  }

  const problems = check?.problems ?? [];
  return (
    <>
      <Card>
        <Label htmlFor="csv">{u.file}</Label>
        <input id="csv" type="file" accept=".csv,text/csv,text/plain" onChange={(e) => onFile(e.target.files?.[0])} className="block w-full text-[14px] file:mr-3 file:h-10 file:rounded-control file:border-0 file:bg-accent file:px-4 file:font-bold file:text-on-accent" />
        {pending && <p className="mt-3 text-[13.5px] text-muted-foreground">{check ? u.importing : u.checking}</p>}
        {error && <p role="alert" className="mt-3 text-[13.5px] font-semibold text-[var(--src-default)]">{error}</p>}
        {done && (
          <div role="status" className="mt-4 rounded-[12px] bg-[var(--src-verified-bg)] p-3 text-[14px] font-bold text-[var(--src-verified)]">
            {fill(u.done, { n: done.imported, created: done.created })} <Link href="/sales" className="underline">{t.sales.title} →</Link>
          </div>
        )}
        {check?.ok && (
          <div className="mt-4 grid gap-3">
            <p className="text-[15px] font-bold">{fill(u.preview, { rows: check.plan.matched, first: check.plan.firstDay ?? "", last: check.plan.lastDay ?? "", days: check.plan.days })}</p>
            {check.plan.newNames.length > 0 && (
              <div>
                <p className="text-[13.5px] font-semibold text-muted-foreground">{u.newItems}</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">{check.plan.newNames.map((n) => <li key={n} className="rounded-full bg-muted px-3 py-1 text-[13px] font-bold">{n}</li>)}</ul>
              </div>
            )}
            <p className="text-[12.5px] text-muted-foreground">{u.replaceNote}</p>
            <div><Button onClick={doImport} disabled={pending}>{pending ? u.importing : fill(u.confirm, { n: check.plan.matched })}</Button></div>
          </div>
        )}
        {problems.length > 0 && (
          <div className="mt-4">
            <p className="text-[13.5px] font-semibold text-[var(--src-default)]">{fill(u.problems, { n: problems.length })}</p>
            <ul className="mt-1 max-h-40 overflow-auto text-[13px] text-muted-foreground">
              {problems.slice(0, 20).map((p, i) => <li key={i}>{p.line > 0 ? fill(u.problemLine, { line: p.line, problem: u.problemCodes[p.code] ?? p.code }) : u.problemCodes[p.code]}</li>)}
            </ul>
          </div>
        )}
      </Card>
      <Card className="bg-muted/50">
        <p className="text-[13px] font-bold text-muted-foreground">{u.example}</p>
        <pre className="mt-2 overflow-auto text-[13px] leading-relaxed">{EXAMPLE}</pre>
        <p className="mt-3 text-[12.5px] text-muted-foreground">{u.tillNote}</p>
      </Card>
    </>
  );
}
