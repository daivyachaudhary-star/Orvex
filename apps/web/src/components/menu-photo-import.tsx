"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Check, Loader2, X } from "lucide-react";
import { fill, type Dict } from "@/i18n";
import { menuPhotoStatusAction, readMenuPhotoAction } from "@/app/menu/photo-actions";
import { MAX_PICK_BYTES, type PhotoItem } from "@/lib/menu-photo/read";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import type { MenuDraftItem } from "@/components/menu-editor";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif";
const LONG_EDGE = 2048;
const TARGET_BYTES = 2.5 * 1024 * 1024;

/** Shrink a phone photo before upload: smaller, upright, and always JPEG. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  for (const q of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= TARGET_BYTES) return blob;
  }
  throw new Error("too_big");
}

interface Row extends PhotoItem {
  include: boolean;
  priceText: string;
  already: boolean;
}

/**
 * "Read my menu from a photo". The result is only a draft: the owner ticks, edits and adds items,
 * and nothing is saved until they save the menu as usual.
 */
export function MenuPhotoImport({ t, existing, onAdd, currencySymbol }: { t: Dict; existing: MenuDraftItem[]; onAdd: (items: MenuDraftItem[]) => void; currencySymbol: string }) {
  const p = t.menu.photo;
  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    menuPhotoStatusAction()
      .then((s) => live && setAvailable(s.available))
      .catch(() => live && setAvailable(false));
    return () => {
      live = false;
    };
  }, []);

  if (available === null) return null;
  if (!available) {
    return (
      <div className="flex items-start gap-3 rounded-[14px] bg-muted/60 p-3 text-[13.5px] text-muted-foreground">
        <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          <span className="font-bold text-foreground">{p.button}</span> {p.unavailable}
        </p>
      </div>
    );
  }

  const onFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setErr(null);
    setRows(null);
    if (file.size > MAX_PICK_BYTES) return setErr(p.errors.too_big);
    if (!/^image\//.test(file.type)) return setErr(p.errors.bad_type);
    setBusy(true);
    try {
      let blob: Blob;
      try {
        blob = await shrink(file);
      } catch (e) {
        return setErr(e instanceof Error && e.message === "too_big" ? p.errors.too_big : p.errors.bad_type);
      }
      const form = new FormData();
      form.append("photo", blob, "menu.jpg");
      const res = await readMenuPhotoAction(form);
      if (!res.ok) return setErr(p.errors[res.error]);
      const taken = new Set(existing.map((i) => i.name.trim().toLowerCase()));
      setRows(
        res.items.map((it) => {
          const already = taken.has(it.name.toLowerCase());
          return { ...it, include: !already, already, priceText: it.price == null ? "" : it.price.toFixed(2).replace(".", ",") };
        }),
      );
    } catch {
      setErr(p.errors.failed);
    } finally {
      setBusy(false);
    }
  };

  const update = (i: number, patch: Partial<Row>) => setRows((r) => r && r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const chosen = rows?.filter((r) => r.include && r.name.trim()) ?? [];

  return (
    <div className="grid gap-3 rounded-[14px] bg-muted/60 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <Button type="button" variant="ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
          {busy ? p.reading : p.button}
        </Button>
        <p className="min-w-[200px] flex-1 text-[12.5px] text-muted-foreground">{p.help}</p>
      </div>
      {err && <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">{err}</p>}

      {rows && (
        <div className="grid gap-2">
          <p className="text-[13.5px] font-bold">{fill(p.found, { n: rows.length })}</p>
          <p className="text-[12.5px] text-muted-foreground">{p.check}</p>
          <ul className="divide-y divide-border rounded-[12px] bg-card shadow-[inset_0_0_0_1px_var(--border)]">
            {rows.map((r, i) => (
              <li key={i} className="grid grid-cols-[auto_1fr] items-center gap-2 px-3 py-2 sm:grid-cols-[auto_1.6fr_1fr_auto]">
                <input type="checkbox" checked={r.include} onChange={(e) => update(i, { include: e.target.checked })} aria-label={fill(p.include, { name: r.name })} className="h-4 w-4 accent-[var(--accent)]" />
                <div>
                  <Input aria-label={t.menu.name} value={r.name} onChange={(e) => update(i, { name: e.target.value })} maxLength={80} className="h-9" />
                  {r.already && <p className="mt-1 text-[12px] text-muted-foreground">{p.already}</p>}
                </div>
                <Input aria-label={t.menu.price} inputMode="decimal" value={r.priceText} onChange={(e) => update(i, { priceText: e.target.value })} placeholder={currencySymbol} className="col-start-2 h-9 sm:col-start-auto" />
                <label className="col-start-2 flex items-center gap-2 text-[13px] font-semibold text-muted-foreground sm:col-start-auto">
                  <input type="checkbox" checked={r.madeAhead} onChange={(e) => update(i, { madeAhead: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                  {r.madeAhead ? t.menu.madeAhead : t.menu.madeToOrder}
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={chosen.length === 0}
              onClick={() => {
                onAdd(chosen.map((r) => ({ name: r.name.trim(), price: r.priceText, cost: "", madeAhead: r.madeAhead, category: r.category })));
                setRows(null);
              }}
            >
              <Check className="h-4 w-4" aria-hidden /> {fill(p.add, { n: chosen.length })}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setRows(null)}>
              <X className="h-4 w-4" aria-hidden /> {p.discard}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
