# Simulation engines (Part 1)

Pure TypeScript calculation code. No UI, database, AI or network. Same inputs and seed give the same result.

```
src/core/                 industry-agnostic: provenance tags, ranges, engine contract, registry, stats, PRNG
src/engines/cafe-hourly/  first engine (economic model: capacity_service)
fixtures/sample-cafe.ts   FICTIONAL sample café and four scenarios
test/                     31 unit tests, incl. hand-checked arithmetic
scripts/demo.ts           prints the sample scenarios
```

Run: `npm install` at the repo root (an `.npmrc` sets `legacy-peer-deps` to dodge an npm 10 resolver bug), then from here `npm test`, `npm run typecheck`, `npm run demo`.

## Shared core (not café-specific)

- **Provenance.** Every input number is `{ value, source, basis?, asOf? }` with source `verified | user_provided | default`. A `default` must state its basis. Inputs can never be `simulated`; every output range is tagged `simulated`.
- **Ranges.** An uncertain input is a number or `{ low, mode, high }` (sampled as triangular).
- **Engine contract** (`src/core/engine.ts`). Any engine returns baseline, scenario and paired delta as p10/p50/p90, a verdict, ranked drivers, every assumption used with its source, warnings, engine id + version, seed, run count, and an input digest.
- **Engines are keyed by economic model**, not industry: `capacity_service` (café, salon, gym), `unit_retail`, `subscription`, `project_hourly`. Only `capacity_service` has an engine. A retail or SaaS engine registers beside it with its own Zod schemas.

## Café hourly engine

Per hour of a typical week: demand (stated covers × demand level × hourly noise) against capacity (staff × covers per staff-hour). Served covers × ticket = revenue; minus food cost share, staff hours × loaded wage, running cost per open hour, then fixed costs.

Scenarios (applied in order):
- `set_staff` days, fromHour–toHour, staff
- `set_hours` days, open–close (omit both to close the day). Closing an hour sends its staff home and lets a share of its customers come another hour that day. Opening a new hour staffs it at the minimum and estimates traffic as a share of the nearest existing hour, unless the owner gives `newHourCovers`.
- `set_price` priceChange (0.1 = +10%), optional `salesShare` (share of today's net sales the repriced items make up; omit for the whole menu). One per scenario. Added in v0.2.0.

### Prices (v0.2.0)

Constant-elasticity demand on the repriced items: items sold × (1 + priceChange)^elasticity. With share `s` repriced, customers × (1 − s + s·q) and spend per customer × (1 − s + s·(1+p)·q) / (1 − s + s·q). Food cost per customer stays at the old ticket × food cost share, because ingredients cost the same whatever the menu price. Fewer customers can free capacity in full hours; more customers after a cut can hit it.

- **Elasticity default** `−2.0 … −0.8 … −0.2` (triangular), source `default`. Basis: Andreyeva, Long & Brownell (2010), *Am J Public Health* 100:216, mean −0.81 for food away from home, range −0.23 to −1.76 over 13 studies. Those are category numbers; one café competes with the next one, so the low end goes to −2.0. The owner replaces it with `assumptions.priceElasticity` (the app derives it from a price test).
- `detail.pricing`: items-sold change at low / most-likely / high elasticity, and the **break-even elasticity** (bisection on −10…0, other assumptions at most-likely) with the matching items-sold change: the number a price test must beat. Only for price-only scenarios.
- **Verdict held back**: with the default elasticity, if the break-even lies inside the assumed range, `likely_better`/`likely_worse` becomes `uncertain` and `PRICE_VERDICT_HELD_BACK` is raised. Also `PRICE_REACTION_ASSUMED` (serious), `PRICE_CHANGE_LARGE` (|change| > 25%), `PRICE_STEADY_STATE` (info).
- Price draws come after all other draws, so scenarios without a price change give exactly the numbers of v0.1.0.

Baseline and scenario use the same random draws, so the delta is the effect of the change alone. Verdict: `likely_better` / `likely_worse` when 80% of runs agree, `negligible` when p10–p90 stays within 0.5% of baseline revenue, else `uncertain`.

## Known limits (read before trusting a number)

- **Defaults are guesses.** Food cost share, covers per staff-hour, recapture, new-hour factor and running cost are placeholders, labelled `default` with their basis. Phase 0 interviews and till data must replace them.
- **Only serving capacity is modelled.** Prep, cleaning, breaks, queues and service quality are not. A staff cut that loses no sales raises `STAFF_CUT_LOOKS_FREE`.
- **Lost demand does not spill to the next hour** when an hour is over capacity, and closing an hour has no long-run effect on regulars.
- **No country rules yet** (minimum shift length, wage law, VAT). Ticket is net of VAT; wage is fully loaded.
- **Price reaction is one number for the whole menu.** No cross-effects (a pricier coffee selling fewer pastries), no reference-price or "round number" effects, no competitor response. Steady state only.
- **Week is the only period.** Seasonality and weather are out of scope.
