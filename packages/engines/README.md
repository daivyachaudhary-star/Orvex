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

Baseline and scenario use the same random draws, so the delta is the effect of the change alone. Verdict: `likely_better` / `likely_worse` when 80% of runs agree, `negligible` when p10–p90 stays within 0.5% of baseline revenue, else `uncertain`.

## Known limits (read before trusting a number)

- **Defaults are guesses.** Food cost share, covers per staff-hour, recapture, new-hour factor and running cost are placeholders, labelled `default` with their basis. Phase 0 interviews and till data must replace them.
- **Only serving capacity is modelled.** Prep, cleaning, breaks, queues and service quality are not. A staff cut that loses no sales raises `STAFF_CUT_LOOKS_FREE`.
- **Lost demand does not spill to the next hour** when an hour is over capacity, and closing an hour has no long-run effect on regulars.
- **No country rules yet** (minimum shift length, wage law, VAT). Ticket is net of VAT; wage is fully loaded.
- **Week is the only period.** Seasonality and weather are out of scope.
