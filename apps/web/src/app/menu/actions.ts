"use server";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { saveMenu } from "@/lib/sales/menu";

export async function saveMenuAction(items: unknown) {
  const store = getStore();
  if (!(await store.getUser())) return { ok: false as const, error: "failed" as const };
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") return { ok: false as const, error: "failed" as const };
  const res = await saveMenu(store, biz.id, items);
  if (res.ok) {
    revalidatePath("/menu");
    revalidatePath("/sales");
    return { ok: true as const, menu: res.menu };
  }
  return res;
}
