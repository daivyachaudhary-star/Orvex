import { beforeEach, describe, expect, it } from "vitest";
import { parseGooglePeriods, parseOsmOpeningHours } from "../src/lib/lookup/opening-hours";
import { readGoogle, readNominatim, readRegister, searchRegister, type Fetcher } from "../src/lib/lookup/providers";
import { cacheKey, cached, lookupBusiness, remember, resetLookupState, takeLookup, type LookupEnv } from "../src/lib/lookup/lookup";
import { foundSourceOf } from "../src/lib/lookup/basis";
import { memoryStore, resetMemoryStore } from "../src/lib/store/memory";
import { completeCafeOnboarding } from "../src/lib/onboarding/complete";
import { cafeFactsToEngineInput } from "../src/lib/onboarding/cafe";

describe("OpenStreetMap opening hours", () => {
  it("reads the usual café week", () => {
    expect(parseOsmOpeningHours("Mo-Fr 08:00-18:00; Sa 09:00-15:00; Su off")).toEqual({
      hours: { weekday: { open: 8, close: 18 }, saturday: { open: 9, close: 15 }, sunday: "closed" },
      approximate: false,
    });
  });
  it("treats days not mentioned as closed, and ignores public holidays", () => {
    expect(parseOsmOpeningHours("Mo-Sa 10:00-20:00; PH off")!.hours).toEqual({ weekday: { open: 10, close: 20 }, saturday: { open: 10, close: 20 }, sunday: "closed" });
  });
  it("rounds to whole hours and says so", () => {
    const r = parseOsmOpeningHours("Mo-Fr 07:30-17:30; Sa,Su 09:00-16:00")!;
    expect(r.hours.weekday).toEqual({ open: 7, close: 18 });
    expect(r.hours.sunday).toEqual({ open: 9, close: 16 });
    expect(r.approximate).toBe(true);
  });
  it("uses the most common weekday pattern when Mon–Fri differ", () => {
    const r = parseOsmOpeningHours("Mo-Th 08:00-18:00; Fr 08:00-22:00; Sa-Su 10:00-22:00")!;
    expect(r.hours.weekday).toEqual({ open: 8, close: 18 });
    expect(r.approximate).toBe(true);
  });
  it("handles a lunch break, past midnight, and 24/7", () => {
    expect(parseOsmOpeningHours("Mo-Fr 08:00-12:00,13:00-17:00")!.hours.weekday).toEqual({ open: 8, close: 17 });
    expect(parseOsmOpeningHours("Fr-Sa 18:00-02:00")!.hours.saturday).toEqual({ open: 18, close: 24 });
    expect(parseOsmOpeningHours("24/7")!.hours.sunday).toEqual({ open: 0, close: 24 });
  });
  it("lets a later rule replace an earlier one", () => {
    expect(parseOsmOpeningHours("Mo-Su 09:00-17:00; Su off")!.hours.sunday).toBe("closed");
  });
  it("refuses what it can't read rather than guess", () => {
    for (const raw of ["sunrise-sunset", "Jan-Mar Mo-Fr 08:00-16:00", "by appointment", "", null, "Mo-Fr 8am-5pm"]) expect(parseOsmOpeningHours(raw)).toBeNull();
  });
  it("reads Google's periods (Sunday = 0)", () => {
    const r = parseGooglePeriods([
      ...[1, 2, 3, 4, 5].map((day) => ({ open: { day, hour: 8, minute: 0 }, close: { day, hour: 18, minute: 0 } })),
      { open: { day: 6, hour: 10 }, close: { day: 6, hour: 16 } },
    ])!;
    expect(r.hours).toEqual({ weekday: { open: 8, close: 18 }, saturday: { open: 10, close: 16 }, sunday: "closed" });
  });
});

describe("reading the sources", () => {
  it("business register: keeps live companies with an 8-digit code, puts the address together", () => {
    const json = {
      status: "OK",
      data: [
        { reg_code: 12345678, name: "Lumi Kohvikud OÜ", status: "R", legal_address: "Harju maakond, Tallinn, Kesklinna linnaosa, Pikk tn 1", zip_code: "10123" },
        { reg_code: "87654321", name: "Vana Lumi OÜ", status: "K", legal_address: "Tartu" },
        { reg_code: "123", name: "Broken" },
      ],
    };
    expect(readRegister(json, "Tallinn")).toEqual([
      { regCode: "12345678", legalName: "Lumi Kohvikud OÜ", status: "R", legalAddress: "Harju maakond, Tallinn, Kesklinna linnaosa, Pikk tn 1, 10123", inTown: true },
    ]);
    expect(readRegister([{ reg_code: "11111111", name: "X OÜ", status: "L" }], "Tartu")[0]!.status).toBe("L");
    expect(readRegister("nonsense", "Tartu")).toEqual([]);
  });

  it("register: tries the name without 'kohvik' when the first search finds little", async () => {
    const asked: string[] = [];
    const fetcher = (async (url: string) => {
      asked.push(decodeURIComponent(new URL(url).searchParams.get("q")!));
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as Fetcher;
    await searchRegister(fetcher, "Kohvik Lumi", "Tartu");
    expect(asked).toEqual(["Kohvik Lumi", "Lumi"]);
  });

  it("OpenStreetMap: keeps businesses, drops roads, reads hours and address", () => {
    const json = [
      { osm_type: "node", osm_id: 42, lat: "58.38", lon: "26.72", category: "amenity", type: "cafe", name: "Kohvik Lumi",
        address: { road: "Rüütli", house_number: "5", postcode: "51007", city: "Tartu" }, extratags: { opening_hours: "Mo-Fr 08:00-18:00; Sa-Su 10:00-16:00" } },
      { osm_type: "way", osm_id: 7, category: "highway", type: "residential", name: "Lumi tänav" },
    ];
    const [p, ...rest] = readNominatim(json, "Tartu");
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ provider: "osm", ref: "node/42", name: "Kohvik Lumi", address: "Rüütli 5, 51007, Tartu", city: "Tartu", lat: 58.38, inTown: true, kind: "cafe" });
    expect(p!.hours).toEqual({ weekday: { open: 8, close: 18 }, saturday: { open: 10, close: 16 }, sunday: { open: 10, close: 16 } });
  });

  it("Google: reads name, address and hours", () => {
    const [p] = readGoogle(
      { places: [{ id: "ChIJabc", displayName: { text: "Kohvik Lumi" }, formattedAddress: "Rüütli 5, Tartu", addressComponents: [{ longText: "Tartu", types: ["locality"] }],
        regularOpeningHours: { periods: [{ open: { day: 1, hour: 9 }, close: { day: 1, hour: 17 } }], weekdayDescriptions: ["Monday: 9–17"] } }] },
      "Tartu",
    );
    expect(p).toMatchObject({ provider: "google", ref: "ChIJabc", city: "Tartu", inTown: true, openingHoursRaw: "Monday: 9–17" });
  });
});

// ---------------------------------------------------------------- the whole lookup, with a fake network

const OSM_HIT = [{ osm_type: "node", osm_id: 1, lat: "59.43", lon: "24.74", category: "amenity", type: "cafe", name: "Kohvik Lumi", address: { city: "Tallinn" }, extratags: { opening_hours: "Mo-Fr 08:00-18:00" } }];

function env(handler: (url: string, init?: RequestInit) => Response | Promise<Response>, extra: Partial<LookupEnv> = {}): LookupEnv & { calls: Array<{ url: string; init?: RequestInit }> } {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as Fetcher;
  return { fetcher, nominatimUrl: "https://nominatim.test", userAgent: "Orvex/test", gate: async () => {}, calls, ...extra };
}
const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });

describe("lookupBusiness", () => {
  beforeEach(() => resetLookupState());

  it("asks the register and the map, and sends an identifying User-Agent to OpenStreetMap", async () => {
    const e = env((url) => (url.includes("ariregister") ? json({ data: [{ reg_code: "12345678", name: "Lumi OÜ", status: "R", legal_address: "Tallinn" }] }) : json(OSM_HIT)));
    const r = await lookupBusiness({ name: "Kohvik Lumi", town: "Tallinn", country: "EE", lang: "et" }, e);
    expect(r.register).toMatchObject({ status: "ok", matches: [{ regCode: "12345678" }] });
    expect(r.places).toMatchObject({ status: "ok", providers: ["osm"], matches: [{ ref: "node/1" }] });
    const osm = e.calls.filter((c) => c.url.startsWith("https://nominatim.test"));
    expect(osm.length).toBe(2); // in town, then country-wide
    expect((osm[0]!.init!.headers as Record<string, string>)["User-Agent"]).toBe("Orvex/test");
    expect(new URL(osm[0]!.url).searchParams.get("countrycodes")).toBe("ee");
    expect(e.calls.some((c) => c.url.includes("googleapis"))).toBe(false);
  });

  it("outside Estonia it doesn't ask the Estonian register", async () => {
    const e = env(() => json([]));
    const r = await lookupBusiness({ name: "Café Blau", town: "Berlin", country: null, lang: "en" }, e);
    expect(r.register.status).toBe("off");
    expect(r.places.status).toBe("empty");
    expect(e.calls.some((c) => c.url.includes("ariregister"))).toBe(false);
  });

  it("reports a source that fails or times out as unavailable, and still shows the other", async () => {
    const e = env((url) => {
      if (url.includes("ariregister")) throw new DOMException("timed out", "TimeoutError");
      return json(OSM_HIT);
    });
    const r = await lookupBusiness({ name: "Kohvik Lumi", town: "Tallinn", country: "EE", lang: "en" }, e);
    expect(r.register.status).toBe("unavailable");
    expect(r.places.status).toBe("ok");
    const down = await lookupBusiness({ name: "Kohvik Lumi", town: "Tallinn", country: "EE", lang: "en" }, env(() => new Response("busy", { status: 503 })));
    expect(down.places.status).toBe("unavailable");
  });

  it("uses Google only when a key is set", async () => {
    const e = env((url) => (url.includes("googleapis") ? json({ places: [{ id: "g1", displayName: { text: "Kohvik Lumi" } }] }) : json([])), { googleKey: "k" });
    const r = await lookupBusiness({ name: "Kohvik Lumi", town: "Tallinn", country: "EE", lang: "en" }, e);
    expect(r.places.providers).toEqual(["google", "osm"]);
    expect(r.places.matches[0]).toMatchObject({ provider: "google", ref: "g1" });
    const g = e.calls.find((c) => c.url.includes("googleapis"))!;
    expect((g.init!.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("k");
  });
});

describe("limits and cache", () => {
  beforeEach(() => resetLookupState());

  it("limits searches per user per hour and per server per day", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(takeLookup("u1", t0, 3, 100)).toBe(true);
    expect(takeLookup("u1", t0, 3, 100)).toBe(false);
    expect(takeLookup("u2", t0, 3, 100)).toBe(true);
    expect(takeLookup("u1", t0 + 3600_001, 3, 100)).toBe(true);
    resetLookupState();
    expect(takeLookup("a", t0, 10, 1)).toBe(true);
    expect(takeLookup("b", t0, 10, 1)).toBe(false);
  });

  it("caches good answers for a day, but not failures", () => {
    const q = { name: "Lumi", town: "Tartu", country: "EE", lang: "en" };
    const ok = { register: { status: "empty" as const, matches: [] }, places: { status: "empty" as const, matches: [], providers: ["osm" as const] } };
    remember(cacheKey(q, false), ok, 0);
    expect(cached(cacheKey({ ...q, name: " lumi " }, false), 1000)).toEqual(ok);
    expect(cached(cacheKey(q, false), 25 * 3600_000)).toBeNull();
    remember(cacheKey({ ...q, town: "Pärnu" }, false), { ...ok, places: { ...ok.places, status: "unavailable" } }, 0);
    expect(cached(cacheKey({ ...q, town: "Pärnu" }, false), 1)).toBeNull();
  });
});

// ---------------------------------------------------------------- saving what the owner confirmed

const base = {
  businessName: "Kohvik Lumi", region: "EE", city: "Tallinn",
  openingHours: { weekday: { open: 8, close: 18 }, saturday: "closed", sunday: "closed" },
  customersPerDay: null, avgSpendGross: null, revenueMonthlyGross: null, staffOnShift: null, staffHourlyCost: null, fixedCostsMonthly: null, foodCostPercent: null, goals: [],
};
const found = {
  on: "2026-12-12",
  register: { regCode: "12345678", legalName: "Lumi Kohvikud OÜ", legalAddress: "Tallinn, Pikk 1" },
  places: [
    { provider: "osm", ref: "node/1", name: "Kohvik Lumi", address: "Pikk 1, Tallinn", city: "Tallinn", lat: 59.43, lon: 24.74 },
    { provider: "osm", ref: "way/2", name: "Kohvik Lumi Tartu", address: "Rüütli 5, Tartu", city: "Tartu", lat: 58.38, lon: 26.72 },
    { provider: "google", ref: "ChIJx", name: "Kohvik Lumi Pärnu", address: "Rüütli 1, Pärnu", city: "Pärnu", lat: 58.38, lon: 24.5 },
  ],
  hoursFrom: { provider: "osm", ref: "node/1", raw: "Mo-Fr 08:00-18:00", hours: { weekday: { open: 8, close: 18 }, saturday: "closed", sunday: "closed" } },
};

describe("sign-up with a found business", () => {
  beforeEach(() => resetMemoryStore());

  it("saves the register entry, every picked place (first = main) and labels the hours with their source", async () => {
    expect(await completeCafeOnboarding(memoryStore, { ...base, found }, "2026-12-12")).toEqual({ ok: true });
    const biz = (await memoryStore.getMyBusiness())!;
    expect(biz.registry).toEqual({ code: "12345678", legalName: "Lumi Kohvikud OÜ", legalAddress: "Tallinn, Pikk 1", checkedOn: "2026-12-12" });
    const locs = await memoryStore.locations(biz.id);
    expect(locs.map((l) => [l.name, l.isPrimary, l.foundVia, l.foundRef])).toEqual([
      ["Kohvik Lumi", true, "osm", "node/1"],
      ["Kohvik Lumi Tartu", false, "osm", "way/2"],
      ["Kohvik Lumi Pärnu", false, "google", "ChIJx"],
    ]);
    // Google's address and position are not kept.
    expect(locs[2]!.address ?? null).toBeNull();
    expect(locs[2]!.lat ?? null).toBeNull();
    const facts = await memoryStore.currentFacts(biz.id);
    const hours = facts.find((f) => f.key === "opening_hours")!;
    expect(hours.source).toBe("user_provided"); // the owner checked it; never "verified"
    expect(foundSourceOf(hours.basis)).toEqual({ provider: "osm", on: "2026-12-12" });
    expect(() => cafeFactsToEngineInput(biz, facts)).not.toThrow();
  });

  it("drops the source label once the owner changed the found hours", async () => {
    await completeCafeOnboarding(memoryStore, { ...base, openingHours: { ...base.openingHours, saturday: { open: 9, close: 15 } }, found }, "2026-12-12");
    const biz = (await memoryStore.getMyBusiness())!;
    const hours = (await memoryStore.currentFacts(biz.id)).find((f) => f.key === "opening_hours")!;
    expect(hours.basis).toBeUndefined();
  });

  it("without a lookup it saves one location from the typed town, as before", async () => {
    await completeCafeOnboarding(memoryStore, base, "2026-12-12");
    const biz = (await memoryStore.getMyBusiness())!;
    expect(biz.registry).toBeUndefined();
    expect((await memoryStore.locations(biz.id)).map((l) => [l.name, l.city, l.foundVia ?? null])).toEqual([["Kohvik Lumi", "Tallinn", null]]);
  });

  it("refuses a malformed registry code or map reference", async () => {
    for (const bad of [{ ...found, register: { ...found.register, regCode: "1234" } }, { ...found, places: [{ ...found.places[0], ref: "<script>" }] }]) {
      expect(await completeCafeOnboarding(memoryStore, { ...base, found: bad }, "2026-12-12")).toMatchObject({ ok: false, error: "invalid" });
    }
    expect(await memoryStore.getMyBusiness()).toBeNull();
  });
});
