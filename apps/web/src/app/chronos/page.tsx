import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { chronosModel } from "@/lib/chronos/model";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { loadChat, type ChatView } from "@/lib/chronos/history";
import type { ChatSummary } from "@/lib/store/types";
import { Chat } from "./chat";

/** Server actions on this page (askChronos) may run this long: the AI gets 40 s, then the built-in answer. */
export const maxDuration = 60;

export default async function ChronosPage({ searchParams }: { searchParams: Promise<{ q?: string; chat?: string }> }) {
  const { q, chat } = await searchParams;
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const { lang, t } = await getI18n();
  const biz = await store.getMyBusiness();
  if (!biz || biz.status !== "active" || biz.economicModel !== "capacity_service") {
    const error = !biz || biz.status !== "active" ? "no_business" : "not_cafe";
    return (
      <Card className="mx-auto mt-8 max-w-md text-center">
        <p className="mb-4">{t.chronos.errors[error]}</p>
        <Link href={error === "no_business" ? "/onboarding" : "/profile"} className={buttonClass("primary")}>
          {error === "no_business" ? t.landing.cta : t.landing.ctaContinue}
        </Link>
      </Card>
    );
  }
  const model = chronosModel();
  // Saved conversations. If the table isn't there yet (migration not applied), CHRONOS still works, unsaved.
  let chats: ChatSummary[] = [];
  let historyReady = true;
  let view: ChatView | null = null;
  let missing = false;
  try {
    chats = await store.listChats(biz.id);
    if (typeof chat === "string" && chat) {
      view = await loadChat(store, biz.id, chat);
      missing = !view;
    }
  } catch (e) {
    historyReady = false;
    console.error("[chronos] conversation history unavailable", e instanceof Error ? e.message : e);
  }
  // A fresh key on every visit: the chat keeps its own state between questions (and moves the address bar itself),
  // so opening any conversation from the list, or the same address again, must start from what was saved.
  return (
    <Chat
      key={`${view?.chat.id ?? "new"}-${crypto.randomUUID()}`}
      t={t}
      lang={lang}
      mode={model.kind}
      modelLabel={model.label}
      currency={biz.currency}
      initialQuestion={!view && typeof q === "string" ? q.slice(0, 500) : ""}
      chats={chats}
      historyReady={historyReady}
      saved={view}
      missing={missing}
    />
  );
}
