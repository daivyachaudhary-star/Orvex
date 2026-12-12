import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, guessMadeAhead, normaliseItems, readMenuPhoto, sniffImageType, type MenuVisionModel } from "../src/lib/menu-photo/read";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);
const fake = (out: unknown): MenuVisionModel & { calls: number } => {
  const m = { calls: 0, async read() { m.calls++; if (out instanceof Error) throw out; return out; } };
  return m;
};

describe("menu photo", () => {
  it("tells image types from their bytes, not their name", () => {
    expect(sniffImageType(jpeg)).toBe("image/jpeg");
    expect(sniffImageType(png)).toBe("image/png");
    expect(sniffImageType(webp)).toBe("image/webp");
    expect(sniffImageType(new Uint8Array([...Buffer.from("GIF89a")]))).toBe("image/gif");
    expect(sniffImageType(new Uint8Array([...Buffer.from("%PDF-1.7")]))).toBeNull();
    expect(sniffImageType(new Uint8Array([...Buffer.from("<svg ")]))).toBeNull();
  });

  it("refuses wrong types and oversized files without calling the model", async () => {
    const m = fake({ items: [{ name: "Latte" }] });
    expect(await readMenuPhoto(new Uint8Array([...Buffer.from("%PDF-1.7")]), m)).toEqual({ ok: false, error: "bad_type" });
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set(jpeg);
    expect(await readMenuPhoto(big, m)).toEqual({ ok: false, error: "too_big" });
    expect(await readMenuPhoto(new Uint8Array(), m)).toEqual({ ok: false, error: "bad_type" });
    expect(m.calls).toBe(0);
  });

  it("cleans the list: trims, drops repeats and empties, never invents prices", () => {
    const items = normaliseItems({
      items: [
        { name: "  Kaneelisai  ", price: 2.8, kind: "food", made_ahead: true },
        { name: "kaneelisai", price: 3 },
        { name: "", price: 1 },
        { name: "Cappuccino", price: null, kind: "drink", made_ahead: false },
        { name: "Mystery", price: -4 },
        { name: "Gold leaf cake", price: 99999 },
        { name: "Flat white", price: 3.456 },
      ],
    });
    expect(items).toEqual([
      { name: "Kaneelisai", price: 2.8, madeAhead: true, category: "food" },
      { name: "Cappuccino", price: null, madeAhead: false, category: "drink" },
      { name: "Mystery", price: null, madeAhead: true, category: null },
      { name: "Gold leaf cake", price: null, madeAhead: true, category: null },
      { name: "Flat white", price: 3.46, madeAhead: false, category: "drink" },
    ]);
  });

  it("guesses made-ahead from the item type, drinks made to order", () => {
    expect(guessMadeAhead("Latte", undefined).madeAhead).toBe(false);
    expect(guessMadeAhead("Must tee", undefined).madeAhead).toBe(false);
    expect(guessMadeAhead("Чай чёрный", undefined).madeAhead).toBe(false);
    expect(guessMadeAhead("Croissant", undefined).madeAhead).toBe(true);
    expect(guessMadeAhead("Anything", "drink").madeAhead).toBe(false);
  });

  it("returns a draft list, or says plainly when the photo isn't a readable menu", async () => {
    const ok = await readMenuPhoto(jpeg, fake({ readable: true, items: [{ name: "Latte", price: 3.5, kind: "drink", made_ahead: false }] }));
    expect(ok).toEqual({ ok: true, items: [{ name: "Latte", price: 3.5, madeAhead: false, category: "drink" }] });
    expect(await readMenuPhoto(jpeg, fake({ readable: false, items: [] }))).toEqual({ ok: false, error: "unreadable" });
    expect(await readMenuPhoto(jpeg, fake({ items: [] }))).toEqual({ ok: false, error: "unreadable" });
    expect(await readMenuPhoto(jpeg, fake("not json"))).toEqual({ ok: false, error: "failed" });
    expect(await readMenuPhoto(jpeg, fake(new Error("network")))).toEqual({ ok: false, error: "failed" });
  });
});
