/**
 * The built-in model: CHRONOS with no AI connected. Free, deterministic, runs on the server.
 *
 * It reads the owner's message with plain word lists (et/en/ru), calls the same tools a real model
 * would, and writes the answer from templates filled only with tool results. So every number comes
 * from the engine or from the owner's own data, and the number guard checks it like any other answer.
 * When it doesn't understand, it says what it can do instead of guessing.
 */
import { fill, getDict, LOCALE, type Dict, type Lang } from "@/i18n";
import { understandChange, type Understood } from "../simulate/understand";
import { describeChange, daysLabel } from "../simulate/describe";
import type { DayToday, ScenarioDraft } from "../simulate/scenario";
import type { ChatModel, ModelReply, ModelTurn, ToolCall } from "./types";

type Intent =
  | { kind: "help" }
  | { kind: "profile" }
  | { kind: "change" }
  | { kind: "detail" }
  | { kind: "pushBack" }
  | { kind: "decide" }
  | { kind: "compare" }
  | { kind: "ideas" }
  | { kind: "decisions" }
  | { kind: "sales" }
  | { kind: "noData" }
  | { kind: "fact"; key: string; value: number };

const has = (s: string, words: string[]) => words.some((w) => s.includes(w));

const W = {
  decide: ["decide", "decided", "log it", "log this", "record it", "record this", "go ahead", "otsus", "otsusta", "salvesta", "решил", "решение", "запиш", "сохрани"],
  detail: ["detail", "why", "explain", "break it down", "üksikasj", "miks", "selgita", "подробн", "почему", "объясни"],
  /** Push-back on the last answer: "how does my profit go down if I don't pay them?" Explain it, don't rerun it. */
  pushBack: [
    "how come", "how does my profit", "how is my profit", "how can my profit", "how can profit", "how does profit", "how is that", "how is it",
    "go down", "goes down", "going down", "went down", "doesn't make sense", "does not make sense", "dont understand", "don't understand",
    "don't have to pay", "dont have to pay", "dont hav to pay", "not paying", "but i save", "but i don", "but i dont", "but i hdont", "but if",
    "kuidas nii", "kuidas mu kasum", "kuidas kasum", "läheb alla", "langeb", "ei saa aru", "ei pea maksma", "aga ma ", "aga kui",
    "как так", "как моя прибыль", "как прибыль", "падает", "снижается", "не понимаю", "не нужно платить", "не надо платить", "но я ", "но если",
  ],
  compare: ["compare", "comparison", "versus", " vs", "side by side", "which is better", "võrdle", "kumb on parem", "сравн", "что лучше"],
  ideas: ["improve", "opportunit", "idea", "what should i", "what could i", "make more money", "earn more", "best change", "parand", "võimalus", "mida ma võiksin", "mida teha", "rohkem teenida", "улучш", "возможност", "иде", "что мне сделать", "больше заработ"],
  decisions: ["my decisions", "past decisions", "decision log", "previous decisions", "how did", "turn out", "turned out", "predicted vs", "otsused", "otsuseid", "otsuste", "kuidas läks", "решения", "решений", "как прошл", "журнал"],
  sales: ["sales", "sell", "sold", "selling", "best day", "leftover", "waste", "top item", "bestseller", "how much to make", "müük", "müü", "jääk", "üle jä", "parim päev", "продаж", "продаё", "прода", "остат", "лучший день", "сколько готовить"],
  noData: ["expense", "spending", "rent", "utilities", "overhead", "cost breakdown", "revenue trend", "last month", "this month", "year over year", "cash flow", "margin", "kulud", "kulu ", "üür", "rahavoog", "eelmine kuu", "marginaal", "расход", "аренд", "прошлый месяц", "денежный поток", "маржа", "выручка за"],
  profile: ["assum", "profile", "my numbers", "eeldus", "profiil", "minu numbr", "предполож", "допущ", "профил", "мои цифр"],
  help: ["help", "what can you", "what do you", "abi", "mida sa oskad", "mida sa saad", "помощ", "что ты умеешь", "что ты можешь"],
  hourCost: ["per hour", "an hour", "hourly", "tunnis", "tunnitasu", "tunni", "в час"],
  cost: ["cost", "wage", "pay ", "maksa", "palk", "kulu", "стоит", "зарплат", "стоимость", "плачу"],
  /** "My time is worth 20 an hour": the owner's own hour value, not a wage. */
  ownTime: ["my time", "my own time", "my hour", "hour of mine", "minu aeg", "minu enda aeg", "minu tund", "моё время", "мое время", "мой час", "моего времени"],
  worth: ["worth", "value", "väärt", "väärtus", "стоит", "ценю", "стоимость"],
};

/** What the owner is asking for. A change sentence the reader understands wins over the word lists, except for explicit requests. */
function intent(raw: string): Intent {
  const s = ` ${raw.toLowerCase()} `;
  const num = s.match(/(\d+(?:[.,]\d+)?)/);
  if (num && has(s, W.ownTime) && (has(s, W.worth) || has(s, W.hourCost)) && !s.includes("%")) return { kind: "fact", key: "owner_hour_value", value: Number(num[1]!.replace(",", ".")) };
  if (num && has(s, W.cost) && has(s, W.hourCost) && !s.includes("%")) return { kind: "fact", key: "staff_hourly_cost", value: Number(num[1]!.replace(",", ".")) };
  if (has(s, W.compare)) return { kind: "compare" };
  if (has(s, W.decisions)) return { kind: "decisions" };
  if (has(s, W.decide)) return { kind: "decide" };
  if (has(s, W.sales) && !has(s, ["price", "hind", "цен"])) return { kind: "sales" };
  if (has(s, W.noData)) return { kind: "noData" };
  if (has(s, W.ideas)) return { kind: "ideas" };
  if (has(s, W.detail)) return { kind: "detail" };
  if (has(s, W.pushBack)) return { kind: "pushBack" };
  if (has(s, W.profile)) return { kind: "profile" };
  if (has(s, W.help)) return { kind: "help" };
  return { kind: "change" };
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

/** Simulation ids the app listed for this conversation, oldest first. */
function simIds(turns: ModelTurn[]): Array<{ id: string; name: string }> {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]!;
    if (t.role === "user" && t.text.startsWith("[App note")) {
      const list = t.text.match(/conversation: (.*)\. Use get_result/)?.[1] ?? "";
      return list.split("; ").map((x) => {
        const m = x.match(/^(sim_\d+): (.*)$/);
        return m ? { id: m[1]!, name: m[2]! } : null;
      }).filter((x): x is { id: string; name: string } => x !== null);
    }
  }
  return [];
}

/** Day names the change reader understands, for follow-up buttons ("Open on Sunday"). */
const FULL_DAY: Record<Lang, Record<string, string>> = {
  en: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" },
  et: { mon: "esmaspäeviti", tue: "teisipäeviti", wed: "kolmapäeviti", thu: "neljapäeviti", fri: "reedeti", sat: "laupäeviti", sun: "pühapäeviti" },
  ru: { mon: "в понедельник", tue: "во вторник", wed: "в среду", thu: "в четверг", fri: "в пятницу", sat: "в субботу", sun: "в воскресенье" },
};

let callSeq = 0;
const call = (name: string, input: unknown): ToolCall => ({ id: `builtin_${(callSeq++).toString(36)}`, name, input });

/** A short name for a what-if, from the changes themselves. */
function simName(t: Dict, draft: ScenarioDraft): string {
  return draft.changes.map((c) => describeChange(t, c)).join("; ").slice(0, 120);
}

export function builtinModel(): ChatModel {
  return {
    kind: "builtin",
    label: "built-in",
    async reply({ turns, lang }): Promise<ModelReply> {
      const t = getDict(lang);
      const b = t.chronos.builtin;
      const f = b.followUps;
      const text = lastUserText(turns);
      let ask = intent(text);
      const sims = simIds(turns);
      // A push-back with nothing run yet is a change question ("but if I close earlier?").
      if (ask.kind === "pushBack") ask = sims.length ? { kind: "detail" } : { kind: "change" };
      const done = resultsThisTurn(turns);
      const say = (out: string, followUps: string[] = []) => ({ text: out, toolCalls: [], stop: "end" as const, followUps });
      const use = (c: ToolCall) => ({ text: "", toolCalls: [c], stop: "tool_use" as const });
      const locale = LOCALE[lang];
      const n = (x: number, dp = 0) => Math.abs(x).toLocaleString(locale, { maximumFractionDigits: dp });
      const signed = (x: number, cur: string) => `${x < 0 ? "−" : x > 0 ? "+" : ""}${n(x)} ${cur}`.trim();
      const why = (u: Extract<Understood, { ok: false }>) => (u.why === "unknown" || u.why === "empty" ? b.help : `${t.simulate.understand.why[u.why]}\n\n${b.helpShort}`);

      // ---------- Step 1: ask the tools for what the question needs ----------
      if (done.length === 0) {
        switch (ask.kind) {
          case "help":
            return say(b.help, [f.ideas, f.sales, f.assumptions]);
          case "noData":
            return say(b.noData, [f.ideas, f.sales]);
          case "profile":
          case "change":
            return use(call("get_profile", {}));
          case "fact":
            return use(call("propose_fact_update", { key: ask.key, value: ask.value, reason: text.slice(0, 300) }));
          case "ideas":
            return use(call("scan_ideas", {}));
          case "decisions":
            return use(call("list_decisions", {}));
          case "sales":
            return use(call("get_sales_insights", {}));
          case "compare":
            if (sims.length < 2) return say(b.compare.need, [f.ideas]);
            return use(call("compare_simulations", { simulationIds: sims.slice(-2).map((x) => x.id) }));
          case "detail":
            if (!sims.length) return say(b.needSim, [f.ideas]);
            return use(call("get_result", { simulationId: sims.at(-1)!.id }));
          case "decide": {
            const last = sims.at(-1);
            if (!last) return say(b.needSim, [f.ideas]);
            return use(call("log_decision", { title: fill(b.decisionTitle, { name: last.name }).slice(0, 160), simulationId: last.id }));
          }
        }
      }

      const r = done[done.length - 1]!;
      if (r.isError) return say(r.name === "run_simulation" ? b.simFailed : b.toolError, [f.ideas]);
      const o = r.output;

      // ---------- Step 2: a change needs the week first, then a run ----------
      if (r.name === "get_profile" && ask.kind === "change") {
        const week = o.week as DayToday[] | null;
        if (!week) return say(b.toolError);
        // A ready-made change, picked from a follow-up button: run it exactly.
        const preset = (o.presets as Array<{ id: string; values: Record<string, string | number> }>).find((p) => fill(t.simulate.presets[p.id] ?? p.id, p.values).toLowerCase() === text.trim().toLowerCase());
        if (preset) return use(call("run_simulation", { name: fill(t.simulate.presets[preset.id] ?? preset.id, preset.values), preset: preset.id }));
        const u = understandChange(text, week);
        if (!u.ok) return say(why(u), [f.ideas, f.sales]);
        const c = u.draft.changes[0]!;
        // "Close on Sunday" when already closed on Sunday.
        if (c.kind === "set_hours" && c.closed && u.draft.changes.length === 1 && c.days.every((d) => week.find((x) => x.day === d)?.closed)) {
          return say(fill(b.alreadyClosed, { days: daysLabel(t, c.days) }), [fill(f.openDays, { days: c.days.map((d) => FULL_DAY[lang][d]).join(", ") })]);
        }
        return use(call("run_simulation", { name: simName(t, u.draft), kind: u.draft.kind, changes: u.draft.changes }));
      }

      // ---------- Step 3: answer from the tool results only ----------
      const cur = (unit: string | undefined) => (unit ?? "").split("/")[0] ?? "";
      // Labels can carry an example in brackets with numbers of its own; the answer uses the bare name.
      const nameOf = (k: string) => (t.simulate.result.assumptions[k] ?? k).replace(/\s*\(.*\)\s*$/, "");

      if (r.name === "get_profile") {
        const own = o.facts.filter((x: any) => x.source !== "default").map((x: any) => t.profile.facts[x.key] ?? x.key);
        const assumed = o.facts.filter((x: any) => x.source === "default").map((x: any) => t.profile.facts[x.key] ?? x.key);
        return say(fill(b.profile, { name: o.business.name, own: own.join(", ") || "–", assumed: assumed.join(", ") || "–" }), [f.ideas]);
      }

      if (r.name === "run_simulation") {
        const ch = o.weeklyProfitChange;
        const c = cur(ch.unit);
        const kind = (done.find((x) => x.name === "get_profile") ? understandChange(text, done.find((x) => x.name === "get_profile")!.output.week) : null) as Understood | null;
        const fromPreset = (done.find((x) => x.name === "get_profile")?.output.presets as Array<{ id: string; kind: ScenarioDraft["kind"]; values: Record<string, string | number> }> | undefined)?.find(
          (p) => fill(t.simulate.presets[p.id] ?? p.id, p.values) === o.name,
        );
        const draftKind: ScenarioDraft["kind"] = fromPreset?.kind ?? (kind?.ok ? kind.draft.kind : "staffing");
        const assumedByReader = !fromPreset && kind?.ok ? kind.assumed : [];
        const parts: string[] = [];
        parts.push(fill(b.sim.head, { verdict: t.simulate.result.verdicts[o.verdict] ?? o.verdict, name: o.name }));
        if (assumedByReader.length) parts.push(fill(b.sim.readAs, { list: assumedByReader.map((a) => t.simulate.understand.assumed[a]).join(" ") }));
        parts.push(
          ch.p10 === ch.p90
            ? fill(b.sim.flat, { p50: signed(ch.p50, c) })
            : fill(b.sim.what, { p50: signed(ch.p50, c), p10: signed(ch.p10, c), p90: signed(ch.p90, c), chance: n(o.chanceProfitUp * 100) }),
        );
        const lc = o.likelyChanges ?? {};
        const fig = [
          Math.round(lc.revenue ?? 0) ? fill(b.sim.figRevenue, { v: signed(lc.revenue, c) }) : "",
          Math.round(lc.labourCost ?? 0) ? fill(b.sim.figLabour, { v: signed(lc.labourCost, c) }) : "",
          Math.round(lc.coversLostToCapacity ?? 0) ? fill(b.sim.figBusy, { v: `${lc.coversLostToCapacity > 0 ? "+" : "−"}${n(lc.coversLostToCapacity)}` }) : "",
          Math.round(lc.coversLostToClosedHours ?? 0) ? fill(b.sim.figClosed, { v: `${lc.coversLostToClosedHours > 0 ? "+" : "−"}${n(lc.coversLostToClosedHours)}` }) : "",
        ].filter(Boolean);
        if (fig.length) parts.push(`${b.sim.figHead} ${fig.join("; ")}.`);
        const ot = o.ownerTime as
          | { hoursBackPerWeek: number; breakEvenHourValue: number | null; ownerHourValue: { low: number; likely: number; high: number; source: string }; weeklyCashAndTimeTogether: { p10: number; p50: number; p90: number } }
          | undefined;
        if (ot) {
          const money = (x: number) => `${n(x, 2)} ${c}`.trim();
          const lines = [fill(b.sim.ownerHours, { hours: n(ot.hoursBackPerWeek) })];
          if (ot.breakEvenHourValue !== null) lines.push(ot.breakEvenHourValue > 0 ? fill(b.sim.ownerBreakEven, { v: money(ot.breakEvenHourValue) }) : b.sim.ownerFree);
          const v = ot.ownerHourValue;
          const both = ot.weeklyCashAndTimeTogether;
          lines.push(
            fill(v.source === "default" ? b.sim.ownerValueGuess : b.sim.ownerValueOwn, {
              low: money(v.low),
              likely: money(v.likely),
              high: money(v.high),
              p50: signed(both.p50, c),
              p10: signed(both.p10, c),
              p90: signed(both.p90, c),
            }),
          );
          parts.push(lines.join(" "));
        }
        parts.push(b.sim.why[draftKind] ?? "");
        const warn = (o.warnings as Array<{ code: string; severity: string }>)
          .filter((w) => w.severity !== "info" && t.simulate.result.warnings[w.code] && !t.simulate.result.warnings[w.code]!.includes("{"))
          .map((w) => t.simulate.result.warnings[w.code]!);
        if (warn[0]) parts.push(`${b.sim.careful} ${warn[0]}`);
        const top = (o.whatMovesItMost as Array<{ key: string }>)[0]?.key;
        if (top) parts.push(fill(b.sim.driver, { driver: nameOf(top) }));
        const mine = [...new Set(o.ownerInputs as string[])].map(nameOf);
        const assumed = [...new Set(o.assumedInputs as string[])].map(nameOf);
        parts.push(assumed.length ? `${mine.length ? fill(b.sim.mine, { list: mine.slice(0, 5).join(", ") }) + " " : ""}${fill(b.sim.assumed, { list: assumed.slice(0, 5).join(", ") })}` : b.sim.allMine);
        const topAssumed = top && (o.assumedInputs as string[]).includes(top);
        const ownerGuess = ot && ot.ownerHourValue.source === "default";
        parts.push(`${b.sim.nextLabel} ${ownerGuess ? b.sim.nextOwner : topAssumed ? fill(b.sim.nextAssumed, { driver: nameOf(top) }) : o.verdict === "likely_better" ? b.sim.nextGood : b.sim.nextOther}`);
        parts.push(b.sim.note);
        const follow = [f.decide, f.why];
        if (sims.length >= 1) follow.push(f.compare);
        return say(parts.join("\n\n"), follow);
      }

      /**
       * The trade-off behind a result in plain words: wages against the customers lost or won, food cost,
       * running cost, and the total. Every number is a metric of the result.
       */
      const explain = (o: any, c: string): string => {
        const ch = (k: string): number => (o.metrics as Array<{ metric: string; change: { p50: number } }>).find((m) => m.metric === k)?.change.p50 ?? 0;
        const profit = ch("operatingProfit");
        const labour = ch("labourCost");
        const revenue = ch("revenue");
        const food = ch("foodCost");
        const running = ch("runningCost");
        const lost = ch("coversLostToCapacity") + ch("coversLostToClosedHours");
        const hours = ch("staffHours");
        const e = b.explain;
        const lines: string[] = [fill(profit < 0 ? e.headDown : profit > 0 ? e.headUp : e.headFlat, { name: o.name })];
        if (Math.round(labour)) lines.push(fill(labour < 0 ? e.wagesSaved : e.wagesMore, { v: signed(-labour, c), hours: n(hours) }));
        if (Math.round(revenue)) lines.push(fill(revenue < 0 ? (Math.round(lost) > 0 ? e.salesLostCustomers : e.salesLost) : Math.round(lost) < 0 ? e.salesWonCustomers : e.salesWon, { v: signed(revenue, c), n: n(lost) }));
        if (Math.round(food)) lines.push(fill(e.food, { v: signed(-food, c) }));
        if (Math.round(running)) lines.push(fill(e.running, { v: signed(-running, c) }));
        lines.push(fill(e.total, { v: signed(profit, c) }));
        if (labour < 0 && revenue < 0) lines.push(e.staffCut);
        return lines.join("\n");
      };

      if (r.name === "get_result") {
        const c = cur(o.metrics[0]?.change.unit);
        const KEYS = ["operatingProfit", "revenue", "labourCost", "coversServed", "coversLostToCapacity", "coversLostToClosedHours", "staffHours"];
        const rows = (o.metrics as Array<{ metric: string; today: { p50: number; unit: string }; withChange: { p50: number }; change: { p50: number; p10: number; p90: number; unit: string } }>)
          .filter((m) => KEYS.includes(m.metric) && (m.change.p50 !== 0 || m.metric === "operatingProfit"))
          .map((m) => {
            const money = (!!c && m.change.unit.startsWith(`${c}/`)) || m.metric === "operatingProfit" || m.metric === "revenue" || m.metric === "labourCost";
            const u = money ? c : "";
            return fill(b.detail.row, { metric: t.simulate.result.metrics[m.metric] ?? m.metric, today: `${n(m.today.p50)} ${u}`.trim(), with: `${n(m.withChange.p50)} ${u}`.trim(), change: signed(m.change.p50, u) });
          });
        const own = (o.assumptions as Array<{ key: string; source: string }>).filter((a) => a.source !== "default").map((a) => nameOf(a.key));
        const assumed = (o.assumptions as Array<{ key: string; source: string }>).filter((a) => a.source === "default").map((a) => nameOf(a.key));
        const drivers = (o.drivers as Array<{ key: string; profitChangeAtLow: number; profitChangeAtHigh: number }>).slice(0, 2).map((d) => fill(b.detail.driverRow, { name: nameOf(d.key), low: signed(d.profitChangeAtLow, c), high: signed(d.profitChangeAtHigh, c) }));
        const parts = [explain(o, c), fill(b.detail.head, { name: o.name }), rows.join("\n")].filter(Boolean);
        if (drivers.length) parts.push(`${b.detail.drivers}\n${drivers.join("\n")}`);
        if (own.length) parts.push(fill(b.sim.mine, { list: [...new Set(own)].join(", ") }));
        if (assumed.length) parts.push(fill(b.sim.assumed, { list: [...new Set(assumed)].join(", ") }));
        parts.push(b.sim.note);
        return say(parts.join("\n\n"), [f.decide, f.ideas]);
      }

      if (r.name === "compare_simulations") {
        const rows = o.ranked as Array<{ name: string; profitChangeLikely: number; profitChangeLow: number; profitChangeHigh: number; chanceProfitUpPercent: number; unit: string }>;
        const c = cur(rows[0]?.unit);
        const lines = rows.map((x) => fill(b.compare.row, { name: x.name, p50: signed(x.profitChangeLikely, c), p10: signed(x.profitChangeLow, c), p90: signed(x.profitChangeHigh, c), chance: x.chanceProfitUpPercent }));
        const [first, second] = rows as [(typeof rows)[0], (typeof rows)[0]];
        const parts = [b.compare.head, lines.join("\n")];
        if (o.gapBetweenFirstAndSecond > 0) parts.push(fill(b.compare.gap, { best: first.name, gap: `${n(o.gapBetweenFirstAndSecond)} ${c}`.trim() }));
        else parts.push(b.compare.tie);
        parts.push(first.profitChangeLow > second.profitChangeHigh ? b.compare.clear : b.compare.overlap);
        parts.push(b.sim.note);
        return say(parts.join("\n\n"), [f.decide, f.ideas]);
      }

      if (r.name === "scan_ideas") {
        const ideas = o.ideas as Array<{ preset: string; values: Record<string, string | number>; profitChangeLikely: number; profitChangeLow: number; profitChangeHigh: number; unit: string }>;
        if (!ideas.length) return say(b.ideas.none, [f.assumptions]);
        const c = cur(ideas[0]!.unit);
        const label = (x: (typeof ideas)[0]) => fill(t.simulate.presets[x.preset] ?? x.preset, x.values);
        const best = ideas.slice(0, 3).map((x) => fill(x.profitChangeLow === x.profitChangeHigh ? b.ideas.rowFlat : b.ideas.row, { name: label(x), p50: signed(x.profitChangeLikely, c), p10: signed(x.profitChangeLow, c), p90: signed(x.profitChangeHigh, c) }));
        const worst = ideas.at(-1)!;
        const parts = [fill(b.ideas.head, { n: o.tried }), best.join("\n")];
        if (ideas.length > 3) parts.push(fill(b.ideas.worst, { name: label(worst), p50: signed(worst.profitChangeLikely, c) }));
        parts.push(b.ideas.caveat);
        parts.push(b.ideas.next);
        return say(parts.join("\n\n"), ideas.slice(0, 2).map(label));
      }

      if (r.name === "list_decisions") {
        const list = o.decisions as Array<any>;
        if (!list.length) return say(b.decisions.none, [f.ideas]);
        const lines = list.slice(0, 5).map((d) => {
          let line = d.predictedProfitChange
            ? fill(b.decisions.row, { title: d.title, p50: signed(d.predictedProfitChange.likely, o.currency), p10: signed(d.predictedProfitChange.low, o.currency), p90: signed(d.predictedProfitChange.high, o.currency) })
            : fill(b.decisions.rowNoPrediction, { title: d.title });
          if (d.checkedIn) {
            line += ` ${fill(b.decisions.checked, { inside: d.insideRange, total: d.checkedMetrics })}`;
            const ex = d.likelyReason && t.decisions.compare.explain[d.likelyReason.code];
            if (ex) line += ` ${fill(b.decisions.reason, { reason: ex[d.likelyReason.direction as "lower" | "higher"] })}`;
          } else line += ` ${d.checkInDue ? b.decisions.due : b.decisions.waiting}`;
          return line;
        });
        const parts = [fill(b.decisions.head, { n: o.total }), lines.join("\n")];
        if (list.some((d) => d.checkInDue)) parts.push(b.decisions.nextDue);
        return say(parts.join("\n\n"), [f.ideas]);
      }

      if (r.name === "get_sales_insights") {
        if (!o.daysRecorded) return say(b.sales.empty, [f.ideas]);
        const dayName = (d: string) => t.simulate.dayNames[d as keyof typeof t.simulate.dayNames] ?? d;
        const parts = [fill(b.sales.head, { days: o.daysRecorded })];
        const best = (o.weekdays as Array<{ day: string; avgUnits: number; avgRevenue: number | null }>).find((w) => w.day === o.bestWeekday);
        if (best) parts.push(fill(best.avgRevenue !== null ? b.sales.bestRev : b.sales.best, { day: dayName(best.day), units: n(best.avgUnits), revenue: best.avgRevenue !== null ? `${n(best.avgRevenue)} ${o.currency}` : "" }));
        if (o.topItems.length) parts.push(fill(b.sales.top, { list: o.topItems.map((p: any) => `${p.name} (${n(p.totalSold)})`).join(", ") }));
        if (o.mostLeftOver.length) parts.push(fill(b.sales.waste, { list: o.mostLeftOver.map((p: any) => `${p.name} ${n(p.wastePercent)}%`).join(", ") }));
        if (o.totals.wastePercent !== null) parts.push(fill(b.sales.totalWaste, { p: n(o.totals.wastePercent) }));
        if (o.makeTomorrow.length) parts.push(fill(b.sales.make, { list: o.makeTomorrow.map((p: any) => `${p.name} ${n(p.low)}–${n(p.high)}`).join(", ") }));
        else if (o.daysUntilSuggestions > 0) parts.push(fill(b.sales.notYet, { n: o.daysUntilSuggestions }));
        parts.push(o.mostLeftOver.length ? b.sales.nextWaste : b.sales.nextKeep);
        parts.push(b.sales.source);
        return say(parts.join("\n\n"), [f.ideas, f.decisions]);
      }

      if (r.name === "propose_fact_update") return say(b.factProposed);
      if (r.name === "log_decision") return say(b.decisionProposed);
      return say(b.help);
    },
  };
}
