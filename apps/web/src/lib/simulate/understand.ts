/**
 * Reads a plain sentence ("close on Sunday", "üks inimene veel lõuna ajal", "поднять цены на 10%")
 * and turns it into a draft for the change form. No AI and no network: a short list of words in
 * English, Estonian and Russian. It fills the form for the owner to check; it never runs anything.
 *
 * When it can't tell what the owner means it says so (`ok: false`) rather than guessing.
 * Every value it had to choose itself (which days, which hours, what share) is listed in
 * `assumed`, so the screen can say so out loud. Client- and server-safe.
 */
import { WEEKDAYS, WEEKDAYS_MON_FRI, WEEKEND, type ChangeDraft, type DayToday, type ScenarioDraft, type Weekday } from "./scenario";

/** Things the reader chose itself. Translation keys under simulate.understand.assumed. */
export type Assumption = "allOpenDays" | "allDay" | "hoursFromOtherDays" | "drinksShare" | "oneHour" | "onePerson" | "ownerTime" | "ownerAfternoons";

/** Why a sentence wasn't understood. Translation keys under simulate.understand.why. */
export type NotUnderstood = "empty" | "unknown" | "twoKinds" | "priceNoPercent" | "priceNoDirection" | "staffNoDirection" | "hoursUnclear" | "notOpen" | "nothingChanges";

export type Understood = { ok: true; draft: ScenarioDraft; assumed: Assumption[] } | { ok: false; why: NotUnderstood };

// ---------- words ----------

/** A word that starts with one of these stems. Works for Cyrillic too, where \b does not. */
const stems = (...xs: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${xs.join("|")})`, "u");
/** Whole words only. */
const words = (...xs: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${xs.join("|")})(?![\\p{L}])`, "u");

const W = {
  price: stems("price", "pricing", "prices", "menu price", "hind", "hinna", "hindu", "hinnad", "цен", "прайс", "стоимост"),
  drinks: stems("coffee", "drink", "beverage", "kohv", "jook", "кофе", "напит"),
  up: stems("raise", "increase", "rais", "put up", "higher", "more expensive", "up ", "hike", "tõst", "suurend", "kallim", "kergit", "подн", "повыс", "увелич", "дорож", "подорож"),
  down: stems("lower", "cut", "reduc", "decreas", "cheaper", "drop", "discount", "aland", "langet", "vähend", "odavam", "allahind", "сниз", "пониз", "уменьш", "дешев", "удешев", "скидк"),

  staff: stems(
    "person", "people", "staff", "staf", "worker", "employ", "emplo", "emply", "empoy", "imploy", "hire", "hiring", "hier", "recruit", "fire", "firing", "let go", "let one go", "lay off", "layoff", "sack", "dismiss", "barista", "waiter", "waitress", "server", "shift", "helper", "hand",
    "inimes", "inimene", "inimest", "töötaja", "tootaja", "töötaj", "palka", "palkam", "vallanda", "lase lahti", "lasen lahti", "lahti lasta", "koonda", "võtta tööle", "võtan tööle", "teenindaja", "barista", "vahetus", "kolleeg", "abiline",
    "человек", "сотрудник", "сотрудн", "нанять", "найм", "нанима", "увол", "уволь", "взять на работу", "работник", "бариста", "официант", "смен", "помощник", "персонал",
  ),
  more: stems("more", "extra", "add", "another", "hire", "hiring", "recruit", "new ", "palka", "uus ", "нанять", "нанима", "новый", "нового", "additional", "plus", "veel", "lisa", "rohkem", "juurde", "ещё", "еще", "добав", "больше", "дополнит", "плюс"),
  fewer: stems("fewer", "less", "remove", "drop", "minus", "cut", "one down", "fire", "firing", "let go", "let one go", "let him go", "let her go", "lay off", "layoff", "sack", "dismiss", "get rid", "vallanda", "lase lahti", "lasen lahti", "lahti lasta", "koonda", "увол", "уволь", "отпуст", "избав", "vähem", "maha", "ära", "меньше", "убра", "сократ", "минус", "сниз"),

  close: stems("close", "closed", "closing", "shut", "day off", "sulge", "suletud", "kinni", "puhkepäev", "закр", "выходн"),
  dontOpen: /(?:don'?t|do not|not) open|ei ava|не (?:откр|работ)/u,
  open: stems("open", "opening", "start", "ava", "avatud", "avame", "lahti", "alusta", "откр", "работ", "начина"),
  earlier: stems("earlier", "sooner", "before", "varem", "varasem", "раньше", "пораньше"),
  later: stems("later", "longer", "hiljem", "kauem", "позже", "позднее", "дольше", "попозже"),

  /** The owner talks about their own time ("so I don't have to stay in the shop"): an owner_off change. */
  ownerTime:
    /(?:i (?:don'?t|do not|wouldn'?t|won'?t) (?:have|need) to|so i can (?:leave|go|rest|take)|myself|my own time|(?:be|stay|work) (?:in|at) the (?:shop|café|cafe|store)|time off|work less|less time (?:in|at)|instead of me|replace me|ma ise|ise ei pea|ma ei pea|minu aeg|minu asemel|vähem tööl|vähem tööd|saaksin ära|мне не (?:надо|нужно)|сам(?:а)? не|меньше работать|моё время|мое время|вместо меня|чтобы (?:я )?(?:мог|могла) уйти|не (?:быть|сидеть|стоять) в)/u,
  lunch: stems("lunch", "midday", "noon", "lõuna", "обед"),
  afternoon: stems("afternoon", "pärastlõuna", "после обеда", "днём", "днем"),
  morning: stems("morning", "breakfast", "hommik", "утр", "завтрак"),
  evening: stems("evening", "night", "õhtu", "вечер"),
};

const DAY_WORDS: Record<Weekday, RegExp> = {
  mon: stems("monday", "mon\\b", "esmasp", "понедельн"),
  tue: stems("tuesday", "tue\\b", "tues\\b", "teisip", "вторник"),
  wed: stems("wednesday", "wed\\b", "kolmap", "сред(?:а|у|ы|ам)(?![\\p{L}])"),
  thu: stems("thursday", "thu\\b", "thur", "neljap", "четверг"),
  fri: stems("friday", "fri\\b", "reede", "пятниц"),
  sat: stems("saturday", "sat\\b", "laup", "суббот"),
  sun: stems("sunday", "sun\\b", "pühap", "воскрес"),
};
const WEEKDAY_WORDS = stems("weekday", "workday", "working day", "tööpäev", "argipäev", "будн", "рабоч(?:ие|им|их) дн");
const WEEKEND_WORDS = stems("weekend", "nädalavahetus", "выходные", "выходных", "выходным");
const EVERY_DAY = stems("every day", "everyday", "daily", "all week", "iga päev", "igapäev", "terve nädal", "каждый день", "ежедневно", "всю неделю");

const NUMBER_WORDS: Array<[RegExp, number]> = [
  [words("one", "an", "a", "üks", "ühe", "üht", "один", "одного", "одну", "одна"), 1],
  [words("two", "kaks", "kahe", "два", "двух", "две"), 2],
  [words("three", "kolm", "kolme", "три", "трёх", "трех"), 3],
];

// ---------- helpers ----------

const has = (re: RegExp, s: string) => re.test(s);

function normalise(text: string): string {
  return ` ${text.toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim()} `;
}

/** "+10%", "10 %", "10 percent", "10 protsenti", "на 10 процентов". Sign kept when written. */
function findPercent(s: string): number | null {
  const m = s.match(/([+\-−]?)\s?(\d{1,3}(?:[.,]\d+)?)\s?(?:%|percent|per cent|pct|protsent|протсент|процент)/u);
  if (!m) return null;
  const n = Number(m[2]!.replace(",", "."));
  return m[1] === "-" || m[1] === "−" ? -n : n;
}

/** 5pm → 17, 17:00 → 17, "kell 17" → 17. Only values 0–24. */
function toHour(n: string, ampm?: string): number | null {
  let h = Number(n);
  if (!Number.isInteger(h)) return null;
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  return h >= 0 && h <= 24 ? h : null;
}

const HOUR = String.raw`(\d{1,2})(?:[:.]00)?\s?(am|pm)?`;

/** A range of hours: "12-14", "from 12 to 14", "12:00–14:00", "kell 12 kuni 14", "с 12 до 14". */
function findRange(s: string): { from: number; to: number } | null {
  const m = s.match(new RegExp(`${HOUR}\\s?(?:-|to|until|till|kuni|до)\\s?${HOUR}`, "u"));
  if (!m) return null;
  const from = toHour(m[1]!, m[2]);
  const to = toHour(m[3]!, m[4]);
  return from !== null && to !== null && to > from ? { from, to } : null;
}

/** One clock time: "at 17", "17:00", "5pm", "kell 17", "в 17", "until 17", "till 17", "kuni 17", "до 17". */
function findTime(s: string): number | null {
  const m =
    s.match(new RegExp(`(?:at|by|until|till|kell|kella|kuni|в|до|к)\\s${HOUR}(?![\\d%])`, "u")) ??
    s.match(/(\d{1,2})[:.]00(?!\d)/u) ??
    s.match(/(\d{1,2})\s?(am|pm)(?![\p{L}])/u);
  if (!m) return null;
  return toHour(m[1]!, m[2]);
}

/** "an hour" → 1, "2 hours" → 2, "kaks tundi" → 2, "на два часа" → 2. Null when no amount of hours is written. */
function findHourAmount(s: string): number | null {
  const m = s.match(/(\d)\s?(?:h\b|hour|hr|tund|tunni|час)/u);
  if (m) return Number(m[1]);
  const w = s.match(/([\p{L}]+)\s(?:hour|tund|tunni|час)/u);
  if (w) for (const [re, n] of NUMBER_WORDS) if (re.test(` ${w[1]} `)) return n;
  if (/(?<![\p{L}])(?:hour|tund|tunni|час)/u.test(s)) return 1;
  return null;
}

/** "one more person" → 1, "2 extra staff" → 2. Ignores numbers that are clock times or percents. */
function findCount(s: string): number | null {
  const cleaned = s
    // "I have 2 employees", "right now 2 people", "mul on 2 töötajat", "у меня 2 сотрудника": today's headcount, not the change.
    .replace(/(?:i (?:have|got|employ)|we have|there are|right now|currently|at the moment|today|mul on|meil on|praegu|hetkel|у меня|у нас|сейчас)\s(?:\p{L}+\s)?\d{1,2}(?![\d:.%])/gu, " ")
    .replace(new RegExp(`${HOUR}\\s?(?:-|to|until|till|kuni|до)\\s?${HOUR}`, "gu"), " ")
    .replace(/(?:at|by|from|until|till|kell|kella|kuni|alates|в|до|с|к)\s\d{1,2}(?:[:.]00)?/gu, " ")
    .replace(/\d{1,2}[:.]00/gu, " ");
  const digit = cleaned.match(/(?<![\d:.])(\d{1,2})(?![\d:.%])/u);
  if (digit) return Number(digit[1]);
  for (const [re, n] of NUMBER_WORDS) if (re.test(cleaned)) return n;
  return null;
}

function findDays(s: string): Weekday[] | null {
  if (has(EVERY_DAY, s)) return [...WEEKDAYS];
  const out = new Set<Weekday>();
  if (has(WEEKDAY_WORDS, s)) WEEKDAYS_MON_FRI.forEach((d) => out.add(d));
  // "выходные" (weekend) also means "day off" in "close on Sunday, make it a day off": only count it when no single day is named.
  for (const d of WEEKDAYS) if (has(DAY_WORDS[d], s)) out.add(d);
  if (has(WEEKEND_WORDS, s) && !WEEKEND.some((d) => out.has(d))) WEEKEND.forEach((d) => out.add(d));
  return out.size ? WEEKDAYS.filter((d) => out.has(d)) : null;
}

type OpenDay = Extract<DayToday, { closed: false }>;
const isOpen = (d: DayToday): d is OpenDay => !d.closed;

/** Puts days with the same values into one change, so the form stays short. */
function group<T extends ChangeDraft>(perDay: Array<{ day: Weekday; change: Omit<T, "days"> }>): ChangeDraft[] {
  const out: Array<{ key: string; change: ChangeDraft }> = [];
  for (const { day, change } of perDay) {
    const key = JSON.stringify(change);
    const hit = out.find((x) => x.key === key);
    if (hit && "days" in hit.change) hit.change.days.push(day);
    else out.push({ key, change: { ...change, days: [day] } as unknown as ChangeDraft });
  }
  return out.map((x) => x.change);
}

// ---------- the three kinds ----------

function readPrice(s: string, assumed: Assumption[]): Understood {
  const pct = findPercent(s);
  if (pct === null || pct === 0) return { ok: false, why: "priceNoPercent" };
  let percent = pct;
  const signed = /[+\-−]\s?\d{1,3}(?:[.,]\d+)?\s?(?:%|percent|protsent|процент)/u.test(s);
  if (!signed) {
    const up = has(W.up, s);
    const down = has(W.down, s);
    if (up === down) return { ok: false, why: "priceNoDirection" };
    percent = down ? -Math.abs(pct) : Math.abs(pct);
  }
  const part = has(W.drinks, s);
  if (part) assumed.push("drinksShare");
  return { ok: true, draft: { kind: "price", changes: [{ kind: "set_price", percent, scope: part ? "part" : "all", sharePercent: 50 }] }, assumed };
}

function readStaff(s: string, today: DayToday[], assumed: Assumption[]): Understood {
  const more = has(W.more, s) || /\+\s?\d/u.test(s);
  const fewer = has(W.fewer, s) || /(?<![\d])-\s?\d(?![\d:.])/u.test(s);
  const n = findCount(s);
  if (more && fewer) return { ok: false, why: "staffNoDirection" };
  if (!more && !fewer && n === null) return { ok: false, why: "staffNoDirection" };
  if ((more || fewer) && n === null) assumed.push("onePerson");

  let days = findDays(s);
  if (!days) {
    days = today.filter(isOpen).map((d) => d.day);
    assumed.push("allOpenDays");
  }

  const range = findRange(s);
  const window = (d: OpenDay): { from: number; to: number } => {
    if (range) return range;
    if (has(W.afternoon, s)) return { from: Math.max(14, d.open), to: d.close };
    if (has(W.lunch, s)) return { from: 12, to: 14 };
    if (has(W.morning, s)) return { from: d.open, to: Math.min(12, d.close) };
    if (has(W.evening, s)) return { from: Math.max(17, d.open), to: d.close };
    return { from: d.open, to: d.close };
  };
  const named = range || has(W.afternoon, s) || has(W.lunch, s) || has(W.morning, s) || has(W.evening, s);
  if (!named) assumed.push("allDay");

  const perDay: Array<{ day: Weekday; change: Omit<ChangeDraft & { kind: "set_staff" }, "days"> }> = [];
  for (const day of days) {
    const d = today.find((x) => x.day === day);
    if (!d || !isOpen(d)) continue;
    const w = window(d);
    const from = Math.max(w.from, d.open);
    const to = Math.min(w.to, d.close);
    if (to <= from) continue;
    const by = n ?? 1;
    const staff = more ? d.staff + by : fewer ? Math.max(0, d.staff - by) : by;
    if (staff === d.staff) continue;
    perDay.push({ day, change: { kind: "set_staff", fromHour: from, toHour: to, staff: Math.min(30, staff) } });
  }
  if (!perDay.length) return { ok: false, why: days.some((day) => today.find((x) => x.day === day && isOpen(x))) ? "nothingChanges" : "notOpen" };
  return { ok: true, draft: { kind: "staffing", changes: group(perDay) }, assumed };
}

/** "Hire someone so I don't have to stay in the shop": the owner steps out, a new person (or nobody) covers. */
function readOwner(s: string, today: DayToday[], assumed: Assumption[]): Understood {
  // Hiring words mean a paid person takes over; otherwise the owner just leaves the others to it.
  const hire = has(W.staff, s) || has(W.more, s);
  let days = findDays(s);
  const range = findRange(s);
  const wholeDay = /(?:same hours|all day|whole day|full[- ]time|opening hours|terve päev|täispäev|täiskoht|kogu päev|весь день|полный день|полную ставку|все часы)/u.test(s);
  const named = range || wholeDay || has(W.afternoon, s) || has(W.lunch, s) || has(W.morning, s) || has(W.evening, s);
  if (!days) {
    days = named ? today.filter(isOpen).map((d) => d.day) : WEEKDAYS_MON_FRI.filter((d) => today.some((x) => x.day === d && isOpen(x)));
    if (named) assumed.push("allOpenDays");
  }
  const window = (d: OpenDay): { from: number; to: number } => {
    if (range) return range;
    if (wholeDay) return { from: d.open, to: d.close };
    if (has(W.lunch, s)) return { from: 12, to: 14 };
    if (has(W.morning, s)) return { from: d.open, to: Math.min(12, d.close) };
    if (has(W.evening, s)) return { from: Math.max(17, d.open), to: d.close };
    return { from: Math.max(14, d.open), to: d.close };
  };
  if (!named) assumed.push("ownerAfternoons");
  const perDay: Array<{ day: Weekday; change: Omit<ChangeDraft & { kind: "owner_off" }, "days"> }> = [];
  for (const day of days) {
    const d = today.find((x) => x.day === day);
    if (!d || !isOpen(d) || d.staff < 1) continue;
    const w = window(d);
    const from = Math.max(w.from, d.open);
    const to = Math.min(w.to, d.close);
    if (to <= from) continue;
    perDay.push({ day, change: { kind: "owner_off", fromHour: from, toHour: to, cover: hire ? "hire" : "none" } });
  }
  if (!perDay.length) return { ok: false, why: "notOpen" };
  assumed.push("ownerTime");
  return { ok: true, draft: { kind: "owner", changes: group(perDay) }, assumed };
}

function readHours(s: string, today: DayToday[], assumed: Assumption[]): Understood {
  const named = findDays(s);
  const range = findRange(s);
  const time = range ? null : findTime(s);
  const earlier = has(W.earlier, s);
  const later = has(W.later, s);
  const closeWord = has(W.close, s) || has(W.dontOpen, s);
  const openWord = has(W.open, s) && !has(W.dontOpen, s);
  const openDays = today.filter(isOpen);
  const fallback = openDays[0];

  // "Open 9–17 on Saturday", "open on Sunday", "avame pühapäeval": set the whole day's hours.
  if (range || (openWord && !closeWord && !earlier && !later && time === null)) {
    const days = named ?? null;
    if (!days) {
      if (!range) return { ok: false, why: "hoursUnclear" };
      assumed.push("allOpenDays");
    }
    const list = days ?? openDays.map((d) => d.day);
    let hours = range ? { open: range.from, close: range.to } : null;
    if (!hours) {
      // Opening a day that is open already, with no new hours, changes nothing.
      if (list.every((day) => today.find((x) => x.day === day && isOpen(x)))) return { ok: false, why: "nothingChanges" };
      if (!fallback) return { ok: false, why: "hoursUnclear" };
      hours = { open: fallback.open, close: fallback.close };
      assumed.push("hoursFromOtherDays");
    }
    return { ok: true, draft: { kind: "hours", changes: [{ kind: "set_hours", days: list, closed: false, open: hours.open, close: hours.close }] }, assumed };
  }

  // "Close on Sunday", "don't open on Mondays": the whole day closed.
  if (closeWord && named && !earlier && !later && time === null) {
    return { ok: true, draft: { kind: "hours", changes: [{ kind: "set_hours", days: named, closed: true, open: fallback?.open ?? 9, close: fallback?.close ?? 17 }] }, assumed };
  }

  // "Close an hour earlier", "close at 17", "open later on weekdays", "stay open until 20 on Saturday".
  const moveClose = closeWord || (later && !openWord) || has(/(?:stay open|open until|open till|open longer|kauem lahti|работать до|дольше)/u, s);
  const moveOpen = openWord && !moveClose;
  if (!moveClose && !moveOpen) return { ok: false, why: "hoursUnclear" };
  if (time === null && !earlier && !later) return { ok: false, why: "hoursUnclear" };
  const amount = findHourAmount(s);
  const by = amount ?? 1;
  if (time === null && amount === null) assumed.push("oneHour");

  let days = named;
  if (!days) {
    days = openDays.map((d) => d.day);
    assumed.push("allOpenDays");
  }
  const perDay: Array<{ day: Weekday; change: Omit<ChangeDraft & { kind: "set_hours" }, "days"> }> = [];
  for (const day of days) {
    const d = today.find((x) => x.day === day);
    if (!d || !isOpen(d)) continue;
    let { open, close } = d;
    if (moveClose) close = time ?? (later ? close + by : close - by);
    else open = time ?? (later ? open + by : open - by);
    open = Math.max(0, open);
    close = Math.min(24, close);
    if (close <= open || (open === d.open && close === d.close)) continue;
    perDay.push({ day, change: { kind: "set_hours", closed: false, open, close } });
  }
  if (!perDay.length) return { ok: false, why: days.some((day) => today.find((x) => x.day === day && isOpen(x))) ? "nothingChanges" : "notOpen" };
  return { ok: true, draft: { kind: "hours", changes: group(perDay) }, assumed };
}

/** The whole reader: which kind of change, then its values. */
export function understandChange(text: string, today: DayToday[]): Understood {
  if (!text.trim()) return { ok: false, why: "empty" };
  const s = normalise(text);
  const assumed: Assumption[] = [];
  // About the owner's own time, unless it is plainly a price or opening-hours change.
  if (has(W.ownerTime, s) && !has(W.price, s) && !has(W.close, s)) return readOwner(s, today, assumed);
  const isPrice = has(W.price, s) || (has(W.drinks, s) && findPercent(s) !== null);
  const isStaff = has(W.staff, s);
  const isHours = !isStaff && (has(W.close, s) || has(W.open, s) || has(W.dontOpen, s) || ((has(W.earlier, s) || has(W.later, s)) && !isPrice));
  const kinds = [isPrice, isStaff, isHours].filter(Boolean).length;
  if (kinds === 0) return { ok: false, why: "unknown" };
  if (kinds > 1) return { ok: false, why: "twoKinds" };
  if (isPrice) return readPrice(s, assumed);
  if (isStaff) return readStaff(s, today, assumed);
  return readHours(s, today, assumed);
}
