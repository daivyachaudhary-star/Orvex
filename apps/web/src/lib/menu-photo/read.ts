import { z } from "zod";

/**
 * Reading a photo of a menu into a draft list. Nothing here saves anything: the owner checks and edits the
 * list first, and only the items they confirm go into the menu (as their own, user-provided data).
 * The photo is processed in memory and never stored.
 */

/** Largest photo the server accepts. The browser shrinks photos before sending, so real ones are far smaller. */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
/** Largest file the owner can pick (it is shrunk in the browser before upload). */
export const MAX_PICK_BYTES = 20 * 1024 * 1024;
export const MAX_ITEMS = 200;

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

/** The file's real type from its first bytes. The browser-reported type is not trusted. */
export function sniffImageType(b: Uint8Array): PhotoType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) return "image/gif";
  return null;
}
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** What the model is asked to return. Loose on purpose: everything is cleaned up in `normaliseItems`. */
export const RawMenuSchema = z.object({
  readable: z.boolean().optional(),
  items: z
    .array(
      z.object({
        name: z.string(),
        price: z.number().nullable().optional(),
        kind: z.string().nullable().optional(),
        made_ahead: z.boolean().nullable().optional(),
      }),
    )
    .default([]),
});
export type RawMenu = z.infer<typeof RawMenuSchema>;

export interface PhotoItem {
  name: string;
  /** Price as read from the photo, or null when none was readable. Never invented. */
  price: number | null;
  /** A guess from the item type. The owner can change it before adding. */
  madeAhead: boolean;
  category: "drink" | "food" | null;
}

const DRINK_WORDS =
  /(?<!\p{L})(coffee|latte|cappuccino|espresso|americano|flat white|mocha|macchiato|cortado|tea|chai|matcha|cocoa|chocolate drink|hot chocolate|juice|smoothie|lemonade|water|soda|cola|beer|wine|cider|milkshake|kohv|tee|mahl|smuuti|limonaad|vesi|õlu|vein|кофе|латте|капучино|эспрессо|чай|какао|сок|смузи|лимонад|вода|пиво|вино)(?!\p{L})/iu;

/** Drinks are usually made to order; food is usually made ahead. Only a starting guess. */
export function guessMadeAhead(name: string, kind: string | null | undefined): { madeAhead: boolean; category: PhotoItem["category"] } {
  const k = (kind ?? "").toLowerCase();
  if (k === "drink" || (!k && DRINK_WORDS.test(name))) return { madeAhead: false, category: "drink" };
  if (k === "food" || k === "") return { madeAhead: true, category: k === "food" ? "food" : null };
  return { madeAhead: true, category: null };
}

/** Clean up what the model returned: trim, drop empties and repeats, keep prices sane, fill the made-ahead guess. */
export function normaliseItems(raw: RawMenu): PhotoItem[] {
  const seen = new Set<string>();
  const out: PhotoItem[] = [];
  for (const r of raw.items) {
    const name = r.name.replace(/\s+/g, " ").trim().slice(0, 80);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const price = typeof r.price === "number" && Number.isFinite(r.price) && r.price > 0 && r.price <= 10000 ? Math.round(r.price * 100) / 100 : null;
    const guess = guessMadeAhead(name, r.kind);
    out.push({ name, price, madeAhead: typeof r.made_ahead === "boolean" ? r.made_ahead : guess.madeAhead, category: guess.category });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

/** The vision model, behind an interface so tests (and another provider later) can stand in. */
export interface MenuVisionModel {
  read(image: { bytes: Uint8Array; mediaType: PhotoType }): Promise<unknown>;
}

export type ReadPhotoResult =
  | { ok: true; items: PhotoItem[] }
  | { ok: false; error: "too_big" | "bad_type" | "unreadable" | "failed" };

export async function readMenuPhoto(bytes: Uint8Array, model: MenuVisionModel): Promise<ReadPhotoResult> {
  if (bytes.length === 0) return { ok: false, error: "bad_type" };
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: "too_big" };
  const mediaType = sniffImageType(bytes);
  if (!mediaType) return { ok: false, error: "bad_type" };
  let raw: unknown;
  try {
    raw = await model.read({ bytes, mediaType });
  } catch {
    return { ok: false, error: "failed" };
  }
  const parsed = RawMenuSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "failed" };
  const items = normaliseItems(parsed.data);
  if (parsed.data.readable === false || items.length === 0) return { ok: false, error: "unreadable" };
  return { ok: true, items };
}
