import { describe, expect, it } from "vitest";
import { understandChange } from "../src/lib/simulate/understand";
import type { DayToday } from "../src/lib/simulate/scenario";

const today: DayToday[] = [
  ...(["mon", "tue", "wed", "thu", "fri"] as const).map((day) => ({ day, closed: false as const, open: 8, close: 18, staff: 2 })),
  { day: "sat", closed: false, open: 9, close: 17, staff: 2 },
  { day: "sun", closed: true },
];
const u = (s: string) => understandChange(s, today);

describe("understandChange", () => {
  it("closes a day", () => {
    for (const s of ["close on Saturday", "sulgeme laupäeval", "закрыть в субботу", "don't open on saturdays"]) {
      const r = u(s);
      expect(r, s).toMatchObject({ ok: true, draft: { kind: "hours", changes: [{ kind: "set_hours", days: ["sat"], closed: true }] } });
    }
  });
  it("opens a closed day with hours from other days, and says so", () => {
    const r = u("open on Sunday");
    expect(r).toMatchObject({ ok: true, draft: { changes: [{ days: ["sun"], closed: false, open: 8, close: 18 }] }, assumed: ["hoursFromOtherDays"] });
    expect(u("avame pühapäeval 10-16")).toMatchObject({ ok: true, draft: { changes: [{ days: ["sun"], open: 10, close: 16 }] } });
    expect(u("открыться в воскресенье с 10 до 15")).toMatchObject({ ok: true, draft: { changes: [{ days: ["sun"], open: 10, close: 15 }] } });
  });
  it("moves closing and opening times", () => {
    expect(u("close an hour earlier on weekdays")).toMatchObject({ ok: true, draft: { changes: [{ days: ["mon", "tue", "wed", "thu", "fri"], open: 8, close: 17 }] } });
    expect(u("close at 16 on friday")).toMatchObject({ ok: true, draft: { changes: [{ days: ["fri"], close: 16 }] } });
    expect(u("open 2 hours later on monday")).toMatchObject({ ok: true, draft: { changes: [{ days: ["mon"], open: 10, close: 18 }] } });
    expect(u("sulgeme tund aega varem")).toMatchObject({ ok: true, assumed: ["allOpenDays"] });
    expect(u("закрываться на час раньше по будням")).toMatchObject({ ok: true, draft: { changes: [{ close: 17 }] } });
    expect(u("stay open until 19 on saturday")).toMatchObject({ ok: true, draft: { changes: [{ days: ["sat"], open: 9, close: 19 }] } });
  });
  it("changes staffing", () => {
    expect(u("one more person at lunch on weekdays")).toMatchObject({ ok: true, draft: { kind: "staffing", changes: [{ days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 12, toHour: 14, staff: 3 }] } });
    expect(u("üks inimene veel lõuna ajal")).toMatchObject({ ok: true, draft: { changes: [{ fromHour: 12, toHour: 14, staff: 3 }] } });
    expect(u("на одного человека меньше после обеда")).toMatchObject({ ok: true, draft: { changes: [{ fromHour: 14, toHour: 18, staff: 1 }, { days: ["sat"], fromHour: 14, toHour: 17, staff: 1 }] } });
    expect(u("one less staff on saturday")).toMatchObject({ ok: true, draft: { changes: [{ days: ["sat"], fromHour: 9, toHour: 17, staff: 1 }] } });
    expect(u("3 people from 11 to 15 on friday")).toMatchObject({ ok: true, draft: { changes: [{ days: ["fri"], fromHour: 11, toHour: 15, staff: 3 }] } });
  });
  it("changes prices", () => {
    expect(u("raise prices 10%")).toMatchObject({ ok: true, draft: { kind: "price", changes: [{ percent: 10, scope: "all" }] } });
    expect(u("tõstame hindu 5%")).toMatchObject({ ok: true, draft: { changes: [{ percent: 5 }] } });
    expect(u("снизить цены на 5 процентов")).toMatchObject({ ok: true, draft: { changes: [{ percent: -5 }] } });
    expect(u("coffee +8%")).toMatchObject({ ok: true, draft: { changes: [{ percent: 8, scope: "part" }] }, assumed: ["drinksShare"] });
  });
  it("says so when it can't tell", () => {
    expect(u("")).toEqual({ ok: false, why: "empty" });
    expect(u("buy a new espresso machine")).toEqual({ ok: false, why: "unknown" });
    expect(u("raise prices")).toEqual({ ok: false, why: "priceNoPercent" });
    expect(u("close on sunday and raise prices 5%")).toEqual({ ok: false, why: "twoKinds" });
    expect(u("close on sunday")).toMatchObject({ ok: true }); // already closed: still a valid change, the engine shows no difference
  });
});

describe("hiring so the owner works less", () => {
  it("reads it as the owner stepping out while a new person covers, on weekday afternoons by default", () => {
    const r = understandChange("what f i hire another emloy so i dont have to stay in the shop as much", today);
    expect(r).toMatchObject({ ok: true, draft: { kind: "owner", changes: [{ kind: "owner_off", days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 14, toHour: 18, cover: "hire" }] } });
    expect(r.ok && r.assumed).toEqual(expect.arrayContaining(["ownerAfternoons", "ownerTime"]));
  });
  it("\"same hours\" means the whole opening hours, every open day", () => {
    const r = understandChange("what if i hire another employ, for the same hours, same pay, so that i dont have to be in the shop as much", today);
    expect(r).toMatchObject({ ok: true, draft: { kind: "owner", changes: [{ days: ["mon", "tue", "wed", "thu", "fri"], fromHour: 8, toHour: 18, cover: "hire" }, { days: ["sat"], fromHour: 9, toHour: 17, cover: "hire" }] } });
    expect(r.ok && r.assumed).toContain("allOpenDays");
  });
  it("understands Estonian and Russian, and named hours", () => {
    expect(understandChange("palkan veel ühe töötaja, et ma ise ei peaks nii palju kohal olema", today)).toMatchObject({ ok: true, draft: { kind: "owner", changes: [{ cover: "hire", fromHour: 14 }] } });
    expect(understandChange("нанять ещё одного сотрудника, чтобы мне не надо было всё время быть в кафе", today)).toMatchObject({ ok: true, draft: { kind: "owner", changes: [{ cover: "hire" }] } });
    expect(understandChange("hire someone for saturday 12-17 so i can take time off", today)).toMatchObject({ ok: true, draft: { kind: "owner", changes: [{ days: ["sat"], fromHour: 12, toHour: 17, cover: "hire" }] } });
  });
  it("without a hire, the owner just leaves the others to it", () => {
    const r = understandChange("what if i work less in the afternoons", today);
    expect(r).toMatchObject({ ok: true, draft: { kind: "owner" } });
    expect(r.ok && r.draft.changes.every((c) => c.kind === "owner_off" && c.cover === "none" && c.fromHour === 14)).toBe(true);
  });
  it("a plain extra person is still a staffing change", () => {
    expect(understandChange("one more person at lunch", today)).toMatchObject({ ok: true, draft: { kind: "staffing" } });
  });
});

describe("letting someone go", () => {
  it("reads fire / let go / lay off / one less in en, et and ru, typos included, and ignores today's headcount", () => {
    for (const q of [
      "right now i have 2 emplys, what if i fire one of them",
      "what if i let one employee go",
      "lay off a worker",
      "one less person",
      "mul on 2 töötajat, mis siis kui vallandan ühe",
      "lasen ühe töötaja lahti",
      "у меня 2 сотрудника, что если уволить одного",
      "уволить сотрудника",
    ]) {
      const r = u(q);
      expect(r, q).toMatchObject({ ok: true, draft: { kind: "staffing" } });
      expect(r.ok && r.draft.changes.every((c) => c.kind === "set_staff" && c.staff === 1), q).toBe(true);
    }
  });
  it("still reads a hire with typos", () => {
    const r = u("what if i hier another staf");
    expect(r.ok && r.draft.changes.every((c) => c.kind === "set_staff" && c.staff === 3)).toBe(true);
  });
});
