/**
 * Demo model: scripted, deterministic, free. Used when no API key is set, so CHRONOS can be shown
 * without cost. It goes through the same tools and number guard as a real model, and writes its
 * answers only from tool results.
 */
import { fill, getDict, LOCALE, type Lang } from "@/i18n";
import type { ChatModel, ModelTurn, ToolCall } from "./types";

type Intent =
  | { kind: "profile" }
  | { kind: "sim"; preset: string }
  | { kind: "detail" }
  | { kind: "decision" }
  | { kind: "fact"; key: string; value: number }
  | { kind: "help" };

const has = (s: string, words: string[]) => words.some((w) => s.includes(w));

const W = {
  lunch: ["lunch", "lõuna", "обед"],
  more: ["more", "extra", "add", "rohkem", "lisa", "больше", "добав", "ещё", "еще"],
  staff: ["staff", "person", "people", "shift", "employee", "töötaja", "inimes", "vahetus", "персонал", "сотрудник", "человек", "смен"],
  weekend: ["weekend", "nädalavahetus", "выходн"],
  sunday: ["sunday", "pühap", "воскрес"],
  saturday: ["saturday", "laupäev", "суббот"],
  open: ["open", "ava", "откры"],
  close: ["close", "earlier", "sulge", "varem", "закры", "раньше"],
  later: ["later", "hiljem", "позже"],
  decide: ["decide", "decided", "log", "otsus", "otsusta", "решил", "решени", "запиш"],
  detail: ["detail", "more about", "why", "explain", "üksikasj", "miks", "selgita", "подробн", "почему", "объясни"],
  profile: ["assum", "profile", "numbers", "eeldus", "profiil", "numbr", "предполож", "допущ", "профил", "цифр"],
  hourCost: ["per hour", "an hour", "hourly", "tunnis", "tunnitasu", "tunni", "в час", "час"],
  cost: ["cost", "wage", "pay", "maksa", "palk", "kulu", "стоит", "зарплат", "стоимость", "плачу"],
};

function intent(raw: string): Intent {
  const s = raw.toLowerCase();
  const num = s.match(/(\d+(?:[.,]\d+)?)/);
  if (num && has(s, W.cost) && has(s, W.hourCost)) return { kind: "fact", key: "staff_hourly_cost", value: Number(num[1]!.replace(",", ".")) };
  if (has(s, W.decide)) return { kind: "decision" };
  if (has(s, W.detail)) return { kind: "detail" };
  if (has(s, W.lunch)) return { kind: "sim", preset: "staffLunchPlusOne" };
  if (has(s, W.sunday)) return { kind: "sim", preset: has(s, W.close) ? "hoursCloseSunday" : "hoursOpenSunday" };
  if (has(s, W.saturday)) return { kind: "sim", preset: "hoursSaturdayLonger" };
  if (has(s, W.staff)) return { kind: "sim", preset: has(s, W.weekend) ? "staffWeekendMinusOne" : has(s, W.more) ? "staffLunchPlusOne" : "staffAfternoonMinusOne" };
  if (has(s, W.later) && has(s, W.open)) return { kind: "sim", preset: "hoursOpenLater" };
  if (has(s, W.close)) return { kind: "sim", preset: "hoursCloseEarlier" };
  if (has(s, W.profile)) return { kind: "profile" };
  return { kind: "help" };
}

const lastUserText = (turns: ModelTurn[]) => {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]!;
    if (t.role === "user" && !t.text.startsWith("[")) return t.text;
  }
  return "";
};

/** Tool results since the owner's last message. */
function resultsThisTurn(turns: ModelTurn[]) {
  const out: Array<{ name: string; output: any; isError?: boolean }> = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]!;
    if (t.role === "user") break;
    if (t.role === "tool") out.unshift(...t.results);
  }
  return out;
}

function latestSimId(turns: ModelTurn[]): string | null {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]!;
    if (t.role === "user") {
      const m = [...t.text.matchAll(/(sim_\d+):/g)].pop();
      if (m) return m[1]!;
    }
  }
  return null;
}

const ALT: Record<string, string> = { hoursCloseSunday: "hoursOpenSunday", hoursOpenSunday: "hoursCloseSunday" };

let callSeq = 0;
const call = (name: string, input: unknown): ToolCall => ({ id: `demo_${(callSeq++).toString(36)}`, name, input });

export function demoModel(): ChatModel {
  return {
    kind: "demo",
    label: "demo",
    async reply({ turns, lang }) {
      const t = getDict(lang);
      const d = t.chronos.demo;
      const ask = intent(lastUserText(turns));
      const done = resultsThisTurn(turns);
      const say = (text: string) => ({ text, toolCalls: [], stop: "end" as const });
      const use = (c: ToolCall) => ({ text: "", toolCalls: [c], stop: "tool_use" as const });

      // Step 1: ask for what the question needs.
      if (done.length === 0) {
        if (ask.kind === "profile") return use(call("get_profile", {}));
        if (ask.kind === "sim") return use(call("run_simulation", { name: d.simNames[ask.preset] ?? ask.preset, preset: ask.preset }));
        if (ask.kind === "fact") return use(call("propose_fact_update", { key: ask.key, value: ask.value, reason: lastUserText(turns).slice(0, 300) }));
        const sim = latestSimId(turns);
        if (ask.kind === "detail" && sim) return use(call("get_result", { simulationId: sim }));
        if (ask.kind === "decision" && sim) {
          const note = [...turns].reverse().find((x): x is Extract<ModelTurn, { role: "user" }> => x.role === "user" && x.text.includes(`${sim}:`));
          const name = note?.text.match(new RegExp(`${sim}: ([^;]+?)(?:;|\\. Use)`))?.[1] ?? "";
          return use(call("log_decision", { title: fill(d.decisionTitle, { name }), simulationId: sim }));
        }
        if (ask.kind === "detail" || ask.kind === "decision") return say(d.needSim);
        return say(d.help);
      }

      // Step 2: answer from the tool results only.
      const r = done[done.length - 1]!;
      if (r.isError) {
        // "Close on Sundays" for a café already closed on Sundays: show the opposite instead.
        const alt = ask.kind === "sim" ? ALT[ask.preset] : undefined;
        if (r.name === "run_simulation" && alt && done.length === 1) return use(call("run_simulation", { name: d.simNames[alt] ?? alt, preset: alt }));
        if (r.name === "run_simulation") return say(d.presetMissing);
        return say(d.toolError);
      }
      const o = r.output;
      const locale = LOCALE[lang];
      const n = (x: number, dp = 0) => Math.abs(x).toLocaleString(locale, { maximumFractionDigits: dp });

      if (r.name === "get_profile") {
        const own = o.facts.filter((f: any) => f.source !== "default").map((f: any) => t.profile.facts[f.key] ?? f.key);
        const assumed = o.facts.filter((f: any) => f.source === "default").map((f: any) => t.profile.facts[f.key] ?? f.key);
        return say(fill(d.profile, { name: o.business.name, own: own.join(", ") || "–", assumed: assumed.join(", ") || "–" }));
      }
      if (r.name === "run_simulation" || r.name === "get_result") {
        const ch = r.name === "run_simulation" ? o.weeklyProfitChange : o.metrics.find((m: any) => m.metric === "operatingProfit").change;
        const cur = (o.weeklyProfitChange?.unit ?? ch.unit ?? "").split("/")[0];
        const money = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}${n(x)} ${cur}`;
        const drivers = (r.name === "run_simulation" ? o.whatMovesItMost : o.drivers) as Array<{ key: string }>;
        const top = drivers[0] ? t.simulate.result.assumptions[drivers[0].key] ?? drivers[0].key : null;
        const assumedKeys: string[] = r.name === "run_simulation" ? o.assumedInputs : o.assumptions.filter((a: any) => a.source === "default").map((a: any) => a.key);
        const assumed = [...new Set(assumedKeys)].map((k) => t.simulate.result.assumptions[k] ?? k);
        const parts = [
          fill(d.simHead, { verdict: t.simulate.result.verdicts[o.verdict] ?? o.verdict, name: o.name }),
          ch.p10 === ch.p90 ? fill(d.simFlat, { p50: money(ch.p50) }) : fill(d.simRange, { p50: money(ch.p50), p10: money(ch.p10), p90: money(ch.p90), chance: n(o.chanceProfitUp * 100) }),
          top ? fill(d.simDriver, { driver: top }) : "",
          assumed.length ? fill(d.simAssumed, { list: assumed.slice(0, 4).join(", ") }) : d.simAllOwn,
        ];
        return say(parts.filter(Boolean).join("\n\n"));
      }
      if (r.name === "propose_fact_update") return say(d.factProposed);
      if (r.name === "log_decision") return say(d.decisionProposed);
      return say(d.help);
    },
  };
}
