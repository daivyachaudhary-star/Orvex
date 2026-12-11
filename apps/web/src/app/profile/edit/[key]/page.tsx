import { notFound, redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { findEditable, formValue } from "@/lib/profile/editable";
import { FactEditor } from "./editor";

export default async function EditFactPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ from?: string }> }) {
  const { key } = await params;
  const { from } = await searchParams;
  const editable = findEditable(key);
  if (!editable) notFound();
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active") redirect("/onboarding");
  const fact = (await store.currentFacts(biz.id)).find((f) => f.key === key);
  const { lang, t } = await getI18n();
  return (
    <FactEditor
      t={t}
      lang={lang}
      factKey={key}
      kind={editable.kind}
      currency={biz.currency}
      initial={formValue(editable, fact?.value)}
      current={fact ? { value: fact.value, source: fact.source } : null}
      back={from === "simulate" ? "simulate" : "profile"}
    />
  );
}
