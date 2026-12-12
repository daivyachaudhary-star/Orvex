"use server";
import { getStore } from "@/lib/store";
import { takeQuestion } from "@/lib/chronos/limit";
import { anthropicMenuReader, menuPhotoAvailable } from "@/lib/menu-photo/anthropic";
import { MAX_PHOTO_BYTES, readMenuPhoto, sniffImageType, type ReadPhotoResult } from "@/lib/menu-photo/read";

/** Photos per user per day that go to the paid model. */
const dailyPhotoLimit = () => {
  const n = Number(process.env.MENU_PHOTO_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
};

export async function menuPhotoStatusAction(): Promise<{ available: boolean }> {
  return { available: menuPhotoAvailable() };
}

/**
 * Read a menu photo into a draft list. Saves nothing and keeps no copy of the photo:
 * the owner reviews the list and the normal menu save stores only what they confirm.
 */
export async function readMenuPhotoAction(form: FormData): Promise<ReadPhotoResult | { ok: false; error: "unavailable" | "limit" }> {
  if (!menuPhotoAvailable()) return { ok: false, error: "unavailable" };
  const user = await getStore().getUser();
  if (!user) return { ok: false, error: "failed" };
  const file = form.get("photo");
  if (!(file instanceof Blob)) return { ok: false, error: "bad_type" };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: "too_big" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Check the file before counting it against the daily limit.
  if (!sniffImageType(bytes)) return { ok: false, error: "bad_type" };
  if (!takeQuestion(`menu-photo:${user.id}`, new Date().toISOString().slice(0, 10), dailyPhotoLimit())) return { ok: false, error: "limit" };
  return readMenuPhoto(bytes, anthropicMenuReader());
}
