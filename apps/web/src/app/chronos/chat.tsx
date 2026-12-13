"use client";
import { InputBeam } from "@/components/ui/border-beam";
import { GlyphField } from "@/components/glyph-field";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, ArrowRight, Check, CircleAlert, History as HistoryIcon, Info, Lock, Send, Sparkles, Wrench, X } from "lucide-react";
import { draftHref } from "@/lib/simulate/draft-url";
import { fill, LOCALE, type Dict, type Lang } from "@/i18n";
import type { ChatState, PastTurn, ChronosReply, NumberFlag, ChronosChart, OutcomeChart as OutcomeData, Proposal, SimRef, SourcesUsed, TraceEntry } from "@/lib/chronos/types";
import { Card, HeroCard } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SourceBadge } from "@/components/ui/source-badge";
import { PriceChart } from "@/components/price-chart";
import { OutcomeChart } from "@/components/outcome-chart";
import { cn } from "@/lib/cn";
import type { ChatSummary } from "@/lib/store/types";
import type { ChatView, SavedMessage } from "@/lib/chronos/history";
import { useSearchParams } from "next/navigation";
import { askChronos, confirmDecision, confirmFactUpdate, deleteChat, openChat, rememberProposal } from "./actions";
import { History } from "./history";

type ProposalState = "open" | "saving" | "saved" | "dismissed" | "failed";

type Msg =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      /** Id of the saved answer, when it was saved. */
      answerId?: string;
      text: string;
      flags: NumberFlag[];
      revised: boolean;
      trace: TraceEntry[];
      proposals: Array<Proposal & { state: ProposalState }>;
      sources: SourcesUsed;
      allowed: number[];
      mode: "builtin" | "llm";
      model: string;
      fallback?: "failed" | "limit";
      followUps: string[];
      sims: SimRef[];
      chart: ChronosChart | null;
      outcome: OutcomeData | null;
    }
  | { role: "error"; text: string };

/** A saved conversation as the chat shows it, with what the owner did to each proposal. */
function fromSaved(messages: SavedMessage[], errors: Record<string, string | undefined>, fallbackError: string): { msgs: Msg[]; sims: SimRef[]; savedIds: Record<string, string> } {
  const msgs: Msg[] = [];
  const sims: SimRef[] = [];
  const savedIds: Record<string, string> = {};
  for (const m of messages) {
    if (m.role === "user") msgs.push({ role: "user", text: m.text });
    else if (m.role === "error") msgs.push({ role: "error", text: errors[m.error] ?? fallbackError });
    else {
      const { proposalStates = {}, ...a } = m.answer;
      sims.push(...a.sims);
      for (const [pid, st] of Object.entries(proposalStates)) if (st.decisionId) savedIds[pid] = st.decisionId;
      msgs.push({ role: "assistant", answerId: m.id, ...a, proposals: a.proposals.map((p) => ({ ...p, state: proposalStates[p.id]?.state ?? "open" })) });
    }
  }
  return { msgs, sims, savedIds };
}

/** The answer with every number the guard could not trace marked. */
function Marked({ text, flags, title }: { text: string; flags: NumberFlag[]; title: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  flags.forEach((f, i) => {
    parts.push(text.slice(at, f.start));
    parts.push(
      <mark key={i} title={title} className="rounded bg-[var(--src-default-bg)] px-0.5 text-[var(--src-default)] underline decoration-wavy decoration-[var(--src-default)] underline-offset-2">
        {text.slice(f.start, f.end)}
      </mark>,
    );
    at = f.end;
  });
  parts.push(text.slice(at));
  return <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{parts}</div>;
}

function formatValue(v: unknown, lang: Lang, t: Dict): string {
  const num = (n: number) => n.toLocaleString(LOCALE[lang], { maximumFractionDigits: 2 });
  if (typeof v === "number") return num(v);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const f = t.profile.format;
    const part = (x: unknown) => (x === "closed" ? f.closed : x && typeof x === "object" && "open" in x ? `${(x as any).open}:00–${(x as any).close}:00` : typeof x === "number" ? num(x) : String(x));
    if ("saturday" in o) return `${f.weekdays} ${part(o.weekday)} · ${f.sat} ${part(o.saturday)} · ${f.sun} ${part(o.sunday)}`;
    if ("weekend" in o) return `${f.weekday} ${part(o.weekday)} · ${f.weekend} ${part(o.weekend)}`;
  }
  return String(v);
}

export function Chat({
  t,
  lang,
  mode,
  modelLabel,
  initialQuestion = "",
  chats: initialChats = [],
  historyReady = true,
  saved = null,
  missing = false,
}: {
  t: Dict;
  lang: Lang;
  mode: "builtin" | "llm";
  modelLabel: string;
  currency: string;
  initialQuestion?: string;
  chats?: ChatSummary[];
  historyReady?: boolean;
  saved?: ChatView | null;
  missing?: boolean;
}) {
  const c = t.chronos;
  const [start0] = useState(() => (saved ? fromSaved(saved.messages, c.errors, c.errors.provider_failed!) : { msgs: [], sims: [], savedIds: {} }));
  const [msgs, setMsgs] = useState<Msg[]>(start0.msgs);
  const [sims, setSims] = useState<SimRef[]>(start0.sims);
  /** Proposal id → id of the decision saved from it, for the "open it" link. */
  const [savedIds, setSavedIds] = useState<Record<string, string>>(start0.savedIds);
  const [chatId, setChatId] = useState<string | null>(saved?.chat.id ?? null);
  const [chats, setChats] = useState<ChatSummary[]>(initialChats);
  /** True after an answer that could not be saved. */
  const [saveFailed, setSaveFailed] = useState(!historyReady);
  const [showMissing, setShowMissing] = useState(missing);
  const [draft, setDraft] = useState(initialQuestion);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (msgs.length === 0 && !pending) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length, pending]);

  /** Keeps the address bar on the open conversation, so reload and back show it again. */
  function setUrl(id: string | null) {
    window.history.replaceState(null, "", id ? `/chronos?chat=${encodeURIComponent(id)}` : "/chronos");
  }

  // The address bar decides which conversation is open. Opening one from the list (or going back to plain
  // /chronos) can reuse this mounted chat, so load what the address asks for when it differs.
  const urlChat = useSearchParams().get("chat");
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (urlChat === chatId || pending) return;
    if (!urlChat) {
      startNew();
      return;
    }
    let live = true;
    setOpening(true);
    openChat(urlChat)
      .catch(() => null)
      .then((view) => {
        if (!live) return;
        setOpening(false);
        if (!view) {
          startNew();
          setShowMissing(true);
          return;
        }
        const s = fromSaved(view.messages, c.errors, c.errors.provider_failed!);
        setMsgs(s.msgs);
        setSims(s.sims);
        setSavedIds(s.savedIds);
        setChatId(view.chat.id);
        setShowMissing(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlChat]);

  function startNew() {
    setMsgs([]);
    setSims([]);
    setSavedIds({});
    setChatId(null);
    setShowMissing(false);
    setUrl(null);
  }

  async function removeChat(id: string): Promise<boolean> {
    const res = await deleteChat(id);
    if (!res.ok) return false;
    setChats((all) => all.filter((x) => x.id !== id));
    if (id === chatId) startNew();
    return true;
  }

  function send(text: string) {
    const q = text.trim();
    if (!q || pending) return;
    const state: ChatState = {
      turns: msgs.flatMap((m): PastTurn[] => (m.role === "user" ? [{ role: "user" as const, text: m.text }] : m.role === "assistant" ? [{ role: "assistant" as const, text: m.text, allowed: m.allowed }] : [])),
      sims,
    };
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setDraft("");
    setShowMissing(false);
    start(async () => {
      let r: ChronosReply;
      let answerId: string | null = null;
      try {
        const res = await askChronos(chatId, state, q);
        r = res.reply;
        answerId = res.answerId;
        if (res.chat) {
          const chat = res.chat;
          setSaveFailed(false);
          if (chat.id !== chatId) {
            setChatId(chat.id);
            setUrl(chat.id);
          }
          // Most recently used first.
          setChats((all) => [{ ...chat, updatedAt: new Date().toISOString() }, ...all.filter((x) => x.id !== chat.id)]);
        } else if (r.ok) setSaveFailed(true);
      } catch {
        r = { ok: false, error: "provider_failed" };
      }
      if (!r.ok) {
        setMsgs((m) => [...m, { role: "error", text: c.errors[r.error] ?? c.errors.provider_failed! }]);
        return;
      }
      setSims((s) => [...s, ...r.sims]);
      const { ok: _ok, ...answer } = r;
      setMsgs((m) => [...m, { role: "assistant", ...answer, ...(answerId ? { answerId } : {}), proposals: r.proposals.map((p) => ({ ...p, state: "open" as const })) }]);
    });
  }

  function setProposal(msgIndex: number, id: string, state: ProposalState, decisionId?: string) {
    setMsgs((all) => all.map((m, i) => (i === msgIndex && m.role === "assistant" ? { ...m, proposals: m.proposals.map((p) => (p.id === id ? { ...p, state } : p)) } : m)));
    // Remember final choices in the saved conversation.
    const m = msgs[msgIndex];
    if ((state === "saved" || state === "dismissed") && chatId && m?.role === "assistant" && m.answerId) {
      rememberProposal(chatId, m.answerId, id, state, decisionId).catch(() => {});
    }
  }

  async function confirm(msgIndex: number, p: Proposal) {
    setProposal(msgIndex, p.id, "saving");
    try {
      const res = p.kind === "fact_update" ? await confirmFactUpdate(p.key, p.value) : await confirmDecision(p, sims);
      const decisionId = res.ok && "id" in res && typeof res.id === "string" ? res.id : undefined;
      if (decisionId) setSavedIds((m) => ({ ...m, [p.id]: decisionId }));
      setProposal(msgIndex, p.id, res.ok ? "saved" : "failed", decisionId);
    } catch {
      setProposal(msgIndex, p.id, "failed");
    }
  }

  return (
    <div className="grid gap-4">
      <HeroCard>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--hero-eyebrow)]">{c.eyebrow}</p>
        <h1 className="mt-2 flex items-center gap-2.5 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">
          <Sparkles className="h-7 w-7" aria-hidden />
          {c.title}
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)]">{c.subtitle}</p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[12.5px] font-semibold text-[var(--hero-ink)]">
          <Info className="h-3.5 w-3.5" aria-hidden />
          {mode === "builtin" ? c.builtinMode : fill(c.llmMode, { model: modelLabel })}
        </p>
      </HeroCard>

      {historyReady && (
        <details className="glass min-w-0 rounded-[18px] px-4 py-3 lg:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[14px] font-extrabold">
            <HistoryIcon className="h-4 w-4" aria-hidden />
            {c.history.title} {chats.length > 0 && <span className="text-muted-foreground">({chats.length})</span>}
          </summary>
          <div className="pt-3">
            <History t={t} lang={lang} chats={chats} activeId={chatId} onDelete={removeChat} onNew={startNew} showTitle={false} />
          </div>
        </details>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <Card className="isolate grid min-w-0 gap-5">
        {showMissing && (
          <p role="status" className="flex items-center gap-2 rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-semibold text-[var(--src-default)]">
            <CircleAlert className="h-4 w-4 shrink-0" aria-hidden />
            {c.history.notFound}
          </p>
        )}
        {msgs.length > 0 && <GlyphField thinking={pending} />}
        {msgs.length === 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {c.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="rounded-[12px] bg-muted px-4 py-3 text-left text-[14px] font-semibold transition-colors hover:bg-[var(--accent-soft)]"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {msgs.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-auto max-w-[85%] rounded-[14px] rounded-br-[4px] bg-accent px-4 py-2.5 text-[15px] text-on-accent fade-up">
              {m.text}
            </div>
          ) : m.role === "error" ? (
            <p key={i} role="alert" className="flex items-center gap-2 rounded-[12px] bg-[var(--src-default-bg)] px-4 py-3 text-[14px] font-semibold text-[var(--src-default)]">
              <CircleAlert className="h-4 w-4 shrink-0" aria-hidden />
              {m.text}
            </p>
          ) : (
            <div key={i} className="grid max-w-[95%] gap-3 fade-up">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold text-muted-foreground">
                <span className="grid h-6 w-6 place-items-center rounded-md text-on-accent" style={{ background: "linear-gradient(135deg,var(--accent-bright),var(--accent-deep))" }} aria-hidden>
                  C
                </span>
                CHRONOS
                {m.sources.simulations.length > 0 && <SourceBadge source="simulated" t={t} />}
              </div>

              {m.fallback && (
                <p className="flex items-start gap-2 rounded-[10px] bg-[var(--src-default-bg)] px-3 py-2 text-[13px] font-semibold text-[var(--src-default)]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {m.fallback === "limit" ? c.fallbackLimit : c.fallback}
                </p>
              )}
              {m.flags.length > 0 && (
                <p className="flex items-start gap-2 rounded-[10px] bg-[var(--src-default-bg)] px-3 py-2 text-[13px] font-semibold text-[var(--src-default)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {c.flagged}
                </p>
              )}
              <Marked text={m.text} flags={m.flags} title={c.flagged} />
              {m.outcome && <OutcomeChart data={m.outcome} t={t} lang={lang} />}
              {m.chart && <PriceChart data={m.chart} t={t} lang={lang} />}

              {m.sims.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {m.sims.map((s) => (
                    <Link key={s.id} href={draftHref(s.draft, s.name)} className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3.5 py-2 text-[13px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
                      {c.openInSimulator} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                  ))}
                </div>
              )}

              {m.proposals.map((p) => (
                <div key={p.id} className="rounded-[12px] p-4 shadow-[inset_0_0_0_1px_var(--border-strong)]">
                  <p className="text-[13px] font-bold text-muted-foreground">{p.kind === "fact_update" ? c.proposal.factTitle : c.proposal.decisionTitle}</p>
                  <p className="mt-1 text-[15px] font-bold">
                    {p.kind === "fact_update" ? `${t.profile.facts[p.key] ?? p.key}: ${formatValue(p.value, lang, t)}` : p.title}
                  </p>
                  {p.kind === "decision" && p.simulationName && <p className="mt-0.5 text-[13px] text-muted-foreground">{fill(c.proposal.basedOn, { name: p.simulationName })}</p>}
                  {p.kind === "fact_update" && <SourceBadge source="user_provided" t={t} className="mt-2" />}
                  {p.state === "open" || p.state === "saving" ? (
                    <div className="mt-3 flex gap-2">
                      <Button disabled={p.state === "saving"} onClick={() => confirm(i, p)} className="h-9 px-4">
                        <Check className="h-4 w-4" aria-hidden />
                        {c.proposal.confirm}
                      </Button>
                      <Button variant="ghost" disabled={p.state === "saving"} onClick={() => setProposal(i, p.id, "dismissed")} className="h-9 px-4">
                        <X className="h-4 w-4" aria-hidden />
                        {c.proposal.dismiss}
                      </Button>
                    </div>
                  ) : (
                    <p role="status" className={cn("mt-3 text-[13.5px] font-bold", p.state === "saved" ? "text-[var(--src-verified)]" : "text-muted-foreground")}>
                      {p.state === "saved" ? (p.kind === "fact_update" ? c.proposal.saved : c.proposal.decisionSaved) : p.state === "failed" ? c.proposal.failed : c.proposal.dismissed}
                      {p.state === "saved" && p.kind === "decision" && savedIds[p.id] && (
                        <Link href={`/decisions/${savedIds[p.id]}`} className="ml-2 text-accent-ink underline underline-offset-[3px]">
                          {c.proposal.decisionOpen}
                        </Link>
                      )}
                    </p>
                  )}
                </div>
              ))}

              <div className="grid gap-1.5 rounded-[12px] bg-muted px-4 py-3 text-[13px]">
                <p className="font-bold">{c.sourcesTitle}</p>
                {m.sources.profile && (
                  <p className="flex flex-wrap items-center gap-1.5">
                    <SourceBadge source="user_provided" t={t} />
                    <SourceBadge source="default" t={t} />
                    {fill(c.sourcesProfile, { own: m.sources.profile.user_provided + m.sources.profile.verified, assumed: m.sources.profile.default })}
                  </p>
                )}
                {m.sources.simulations.map((s) => (
                  <p key={s.id}>{fill(c.sourcesSim, { name: s.name })}</p>
                ))}
                {m.sources.assumedInSims.length > 0 && (
                  <p className="text-[var(--src-default)]">
                    {fill(c.sourcesAssumed, { list: m.sources.assumedInSims.map((k) => t.simulate.result.assumptions[k] ?? k).join(", ") })}
                  </p>
                )}
                {!m.sources.profile && m.sources.simulations.length === 0 && <p className="text-muted-foreground">{c.sourcesNone}</p>}
                {m.trace.length > 0 && (
                  <p className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                    <Wrench className="h-3.5 w-3.5" aria-hidden />
                    {m.trace.map((x) => `${c.trace[x.tool] ?? x.tool}${x.ok ? "" : ` (${c.traceFailed})`}`).join(" · ")}
                  </p>
                )}
                {m.revised && <p className="text-muted-foreground">{c.revised}</p>}
              </div>
              <p className="flex items-start gap-1.5 text-[12.5px] leading-snug text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                {c.disclaimer}
              </p>
            </div>
          ),
        )}

        {!pending && (() => {
          const last = msgs.at(-1);
          return last?.role === "assistant" && last.followUps.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {last.followUps.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="rounded-full bg-muted px-3.5 py-2 text-left text-[13.5px] font-bold transition-colors hover:bg-[var(--accent-soft)] hover:text-accent-ink">
                  {s}
                </button>
              ))}
            </div>
          ) : null;
        })()}
        {opening && <p className="animate-pulse text-[14px] font-semibold text-muted-foreground">{c.thinking}</p>}
        {pending && <p className="animate-pulse text-[14px] font-semibold text-muted-foreground">{c.thinking}</p>}
        <div ref={endRef} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
          className="flex items-end gap-2 border-t border-[var(--border)] pt-4"
        >
          <InputBeam className="min-w-0 flex-1" active={!pending}>
            <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder={c.placeholder}
            aria-label={c.placeholder}
            className="block min-h-[52px] w-full resize-none rounded-control bg-muted px-3.5 py-2.5 text-[15px] shadow-[inset_0_0_0_1px_var(--border-strong)] outline-none focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--ring),0_0_0_3px_color-mix(in_srgb,var(--ring)_20%,transparent)]"
          />
          </InputBeam>
          <Button type="submit" disabled={pending || !draft.trim()} aria-label={c.send}>
            <Send className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{c.send}</span>
          </Button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {msgs.length > 0 && (
            <button type="button" onClick={startNew} className="text-[13px] font-bold text-accent-ink hover:underline underline-offset-[3px]">
              {c.clear}
            </button>
          )}
          {chatId && !saveFailed ? (
            <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
              <Lock className="h-3.5 w-3.5" aria-hidden />
              {c.history.saved}
            </p>
          ) : saveFailed && msgs.length > 0 ? (
            <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
              <Info className="h-3.5 w-3.5" aria-hidden />
              {c.history.notSaved}
            </p>
          ) : null}
        </div>
      </Card>
      {historyReady && (
        <aside className="sticky top-4 hidden lg:block">
          <Card className="max-h-[calc(100vh-2rem)] overflow-y-auto">
            <History t={t} lang={lang} chats={chats} activeId={chatId} onDelete={removeChat} onNew={startNew} />
          </Card>
        </aside>
      )}
      </div>
    </div>
  );
}
