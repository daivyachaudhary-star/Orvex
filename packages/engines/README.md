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

### Service quality (v0.3.0)

Fewer staff means longer queues, and some customers are lost: they walk away, or come back less often after slow service. Per hour, the share of customers who would wait longer than `waitPatienceMinutes` comes from the M/M/c queue (Erlang C): `P(wait > t) = C(c, a) · e^(−(cμ − λ)t)`, with λ = customers per hour, c = staff, μ = covers per staff-hour, a = λ/μ. At or above full capacity it is 1. Of those customers, `slowServiceLoss` are lost.

- **Today is the reference.** The stated customer numbers are what the café serves today, so today's waits are already in them. Only the change in waits against today counts: a cut loses customers, an extra person at a stretched hour wins some back (negative `coversLostToWaits`). The baseline is unchanged from v0.2.0.
- `coversLostToCapacity` now means all customers lost to being too busy (longer waits plus demand beyond capacity); `coversLostToWaits` is the waits part.
- **Defaults (v0.6.0).** `waitPatienceMinutes` 3 … 5 … 8 is a guess: no study found for café counters. `slowServiceLoss` 0.1 … 0.2 … 0.6 (was 0.15 … 0.35 … 0.6): the low end is fitted to a supermarket deli counter ([Lu et al. 2013](https://ideas.repec.org/a/inm/ormnsc/v59y2013i8p1743-1763.html)), the high end is set by US drive-throughs ([Allon et al. 2011](https://business.columbia.edu/sites/default/files-efs/pubfiles/5373/customer_wait_fastfood.pdf)), the middle is a guess between them. The working is next to the number in `model.ts`. Owners set their own from the profile (`wait_patience_minutes`, `slow_service_loss`). `slowServiceLoss: 0` switches the effect off.
- With the defaults at their middle, cutting one of two people breaks even at about 23 customers an hour, just past the 20 one person can serve (€14 wage, €6.50 spend, 30% food cost). Below that the cut wins, above it it loses. At that point the limit is how many customers one person can serve (`coversPerStaffHour`, still a guess), not the waiting settings.
- A staff cut on a default `slowServiceLoss` that loses customers raises `SERVICE_LOSS_ASSUMED` (caution). `STAFF_CUT_LOOKS_FREE` now only fires when the cut loses nobody even counting queues.
- Service draws use their own random stream, so every other draw matches v0.2.0 for the same seed.

Baseline and scenario use the same random draws, so the delta is the effect of the change alone. Verdict: `likely_better` / `likely_worse` when 80% of runs agree, `negligible` when p10–p90 stays within 0.5% of baseline revenue, else `uncertain`.

## Known limits (read before trusting a number)

- **Defaults are guesses.** Food cost share, covers per staff-hour, recapture, new-hour factor and running cost are placeholders, labelled `default` with their basis. Phase 0 interviews and till data must replace them.
- **Serving capacity and queues are modelled; other work is not.** Prep, cleaning, dishes and breaks (who covers a solo person's break?) are not. The queue model assumes random arrivals and service times; real counters serve more evenly (shorter waits) but people arrive in bursts (longer waits). A staff cut that loses nobody raises `STAFF_CUT_LOOKS_FREE`.
- **Lost demand does not spill to the next hour** when an hour is over capacity, and closing an hour has no long-run effect on regulars.
- **No country rules yet** (minimum shift length, wage law, VAT). Ticket is net of VAT; wage is fully loaded.
- **Price reaction is one number for the whole menu.** No cross-effects (a pricier coffee selling fewer pastries), no reference-price or "round number" effects, no competitor response. Steady state only.
- **Week is the only period.** Seasonality and weather are out of scope.
