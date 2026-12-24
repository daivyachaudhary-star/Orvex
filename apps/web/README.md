# Web app (Parts 2, 3 and 4)

Next.js 16 + Supabase. Owner signs in with an email link, picks their business type, answers about ten questions, and gets a business profile where every number is tagged **You told us**, **Assumed** or **Verified**.

```
supabase/migrations/   core schema (industry-agnostic) + row-level security
src/app/theme.css      ALL colours, radii and the accent. Change the look here.
src/i18n/              en.ts (source), et.ts, ru.ts. Same keys enforced by TypeScript and a test.
src/lib/onboarding/    industries list; café answers → facts → engine input
src/lib/store/         data access: Supabase, or in-memory demo store
src/components/ui/     small shadcn-style components (Button, Card, Segmented, SourceBadge…)
src/lib/simulate/      what-if drafts and presets (client-safe), run on the profile (server), text codes
src/app/simulate/      the "Try a change" screen: staffing and opening-hours scenarios and results
```

## Simulations (Part 3)

`/simulate` loads the owner's current facts, turns them into the café engine's input (`cafeFactsToEngineInput`), and runs one what-if as a server action. The engine does every calculation; the app only formats. Each result shows today vs the change with p10/p50/p90, the engine's verdict, its warnings (translated by code and `params`), the assumptions that move the answer most, the hours that change, and every assumption with its source tag and basis. Every profile number can be changed at `/profile/edit/<key>` (linked from the profile and from each assumption in a result). A change is stored as a new fact version tagged `user_provided`; the old version is kept. Two optional numbers, customers one person serves per hour and running cost per open hour, replace the engine's own defaults once the owner adds them.

Runs are not saved on their own; a run is saved when the owner records it as a decision (Part 4).

## Decision log (Part 4)

Under a result, **Record this decision** saves the change, a start date and a check-in date (14/30/60/90 days, default 30). The server runs the scenario again (the engine is deterministic for the same inputs and seed) and pins that result, never the browser's copy: p10/p50/p90 for profit, revenue, staff cost, customers served, customers not served and staff hours, with and without the change; every assumption with its source tag and basis; the engine id, version, seed and input digest; and the id and version of every fact read. A database trigger refuses any later edit to the pinned prediction.

`/decisions` lists them with their check-in state. On `/decisions/<id>` the owner enters actual numbers (revenue, staff cost; customers and staff hours optional), as an average week or as totals for the period, revenue with or without VAT. They are stored per week as `user_provided` facts (`actual.*`, `as_of` = end of the period) and as a snapshot on the decision. The comparison (`src/lib/decisions/compare.ts`, pure) says inside / below / above the 80% range for each number (±5% where the model gave a single number, e.g. staff cost from a fixed rota), and ranks likely explanations: numbers the owner gave beat guesses, our own guesses (`default`) come before the owner's numbers, then by how much each assumption moved profit in the original run. Customers and staff hours let it tell "fewer customers" from "smaller spend" and "different rota" from "different hourly cost"; without them it says so. A check-in needs at least one full week since the start and can be corrected later.

## Run it

From the repo root: `npm install`, then `npm run dev` and open http://localhost:3000.

With no Supabase values set the app runs in **demo mode**: no login, data kept in memory, lost on restart. A banner says so.

**CHRONOS without AI.** With no AI key set, CHRONOS runs in **built-in mode**: free, nothing leaves the app. It reads plain sentences in et/en/ru (`src/lib/simulate/understand.ts`, also used by the "What change are you thinking of?" box on Try a change), calls the same tools an AI would (`src/lib/chronos/tools.ts`) and writes answers from templates (`src/lib/chronos/builtin.ts`). Every number comes from the engine or the owner's data and passes the number guard. To turn on an AI later, set `ANTHROPIC_API_KEY` (Claude) in the hosting settings; nothing else changes. `CHRONOS_PROVIDER=groq` plus `GROQ_API_KEY` uses Groq for your own testing; `CHRONOS_PROVIDER=gemini` plus `GEMINI_API_KEY` uses Google Gemini (see `.env.example` and LEGAL.md: real customers need Gemini's paid tier).

Tests: `npm test` (from `apps/web`) runs the migration on an in-process Postgres (PGlite) and checks versioning, provenance rules and row-level security; plus onboarding, store and translation tests.

**Saved CHRONOS conversations.** Every question and answer on `/chronos` is saved per user (`chronos_chat` + `chronos_message`, migration `20261216000000_chronos_chats.sql`), with the answer exactly as shown (sources, charts, simulations), so `/chronos?chat=<id>` reopens it and the next question carries on from the saved turns. The list sits beside the chat (under a fold on phones); each conversation has a delete button. Row-level security: only the user who wrote a conversation, and only while they own the business, can read or add to it. Without the migration CHRONOS still answers, unsaved, and logs `[chronos] … history unavailable`.

**Today, demo café and activity log.** `/today` is the owner's home screen (`/` and sign-in send an owner with a set-up business there): a built-in CHRONOS note (no AI: check-ins due, latest sales vs a usual same weekday, leftovers, tomorrow's amounts, and the best ready-made change, streamed in after the engine has run them), predicted vs actual for checked decisions, check-ins waiting, latest sales, tomorrow's amounts, recent simulations and recent activity. Read-only; every button leads to the page where a change is made. `/sample` is the demo café (made-up café in Tallinn, eight weeks of invented sales, three decisions pinned from real engine runs, one already checked): tabs Today, Try a change (`/sample/try`, accepts `?draft=`), Decisions (`/sample/decisions/[id]`) and Activity. Built fresh on each visit from `lib/demo/cafe.ts`; nothing is stored. `/activity` lists the activity log (`activity_event`, migration `20261217000000_activity_log.sql`): profile edits, menu and price changes, simulations on the owner's numbers (a re-run of the same change within 10 minutes is logged once), decisions, check-ins and sales entry/uploads, each with its source label and whether the owner confirmed it from CHRONOS. Append-only by row-level security and a trigger. Without the migration everything still works; the log shows "not switched on yet" and the server logs `[activity] could not log`.

## Connect Supabase

1. In the Supabase dashboard: **SQL Editor → New query**, paste the whole of `supabase/migrations/20261211000000_core.sql`, **Run**. Then do the same with each later file in `supabase/migrations/`, in name order (decision log, legal acceptance, daily sales, business lookup, CHRONOS chats).
2. **Authentication → URL Configuration**: set Site URL to the app's address and add `<address>/auth/callback` to Redirect URLs.
3. **Project Settings → API**: copy the Project URL and the `anon` `public` key into the hosting environment (or `.env.local` locally) as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and set `NEXT_PUBLIC_SITE_URL`. See `.env.example`.

Never use the `service_role` key in this app. The `anon` key is safe in the browser because row-level security limits every user to their own business.

## Company dashboard

`/company` is a private page for the people running a product: users, reviews, revenue, costs and profit (migration `20261224120000_company_dashboard.sql`). Every table is keyed by `company`, so another online business can be added later as a second row with its own members; Orvex is the first and only one now. User numbers are read live from this database for the company with `source = 'orvex'` (another company needs its own source; until then the page says "not connected"). Revenue and costs are typed in by a member, because no payment provider is connected. Profit is always in minus out.

Access is decided by the database: only rows in `company_member` can read anything, everyone else gets "not found", and the app has no way to add a member. After running the migration, add yourself in the Supabase SQL editor with the email you sign in to Orvex with:

```sql
insert into public.company_member (company_id, user_id)
select c.id, u.id from public.company c, auth.users u
where c.source = 'orvex' and lower(u.email) = lower('YOUR-EMAIL-HERE');
```

It must say 1 row. Never commit the real address: this repo is public.

**Reviews.** Every user has a review form on `/profile`, and a small card asks for a review every 4 days (first time 4 days after sign-up), until they leave one or choose "Don't ask again" (`src/lib/company/ask.ts`; the timing is kept in the browser). One review per user, replaced when they send again. Members can't edit or delete a user's review.

## Sales tracker

`/sales` (insights), `/sales/entry` (end of day), `/sales/live` (with each sale), `/sales/import` (CSV from a till), `/menu`. Daily totals live in `daily_sales`, one row per item and day, with `origin` manual / csv / till. Only `till` counts as `verified`, and only a server-side connector can write it (row-level security refuses it from the browser). A future till integration should map till products to `offering` rows and upsert `daily_sales` (and `sale_event` if it has per-sale times) with origin `till`. The maths is in `packages/engines/src/sales`.

## "Is this you?" at sign-up

After the name and town, the sign-up searches public sources (`src/lib/lookup/`, server action `src/app/onboarding/lookup-actions.ts`) and shows what it found. Nothing is saved there: only what the owner ticks is sent with the finished answers and saved by `completeCafeOnboarding`.

- **Estonian business register**: the public autocomplete service (no contract, CC BY 4.0). Legal name, registry code, status, registered address. Saved on `business` (`registry_code`, `legal_name`, `legal_address`, `register_checked_on`). It does not give company size; that is only in the yearly bulk files.
- **OpenStreetMap** (Nominatim): name, address, position, opening hours. One search in the town, one in the whole country (to find other locations). Max 1 request per second for the whole app, identifying User-Agent, results cached 24 h, never search-as-you-type.
- **Google Places**: only when `GOOGLE_PLACES_API_KEY` is set. Only the place id, name and town are kept, as Google's terms ask.

Picked places become `location` rows (first = `is_primary`), with `found_via`/`found_ref`/`found_on`. The screens still use one location. Hours from a picked place prefill the hours step; if the owner leaves them unchanged, the `opening_hours` fact is `user_provided` with a basis naming the source (shown as "Found on OpenStreetMap…"). Found data is never tagged `verified`. Limits: 10 searches per user per hour, 500 per server per day (env `LOOKUP_HOURLY_LIMIT`, `LOOKUP_DAILY_LIMIT`; `LOOKUP_DISABLED=1` turns it off). Each source times out after 6 s; a failed source shows "didn't answer" with a retry, and the owner can always carry on. Needs migration `20261215000000_business_lookup.sql`; without it sign-up still works, minus the found details.

## Data model in one paragraph

`business` (industry is free text, so a new industry needs no migration) → `location`, `offering`, `goal`, `decision`, and `fact`. A fact is one value with a unit and a source (`verified` / `user_provided` / `default`; `simulated` is refused). A `default` must say what it is based on. Facts are append-only: `record_fact()` adds a new version and marks the old one superseded, so a past simulation can always be re-run on the numbers it used. `current_fact` shows the latest version of each.

## Known gaps

- Estonian and Russian text is a draft by Claude: have a native speaker read it before real owners see it.
- Regional defaults are placeholders, labelled as such. Only Estonia and a generic EU set exist.
- Customers are spread over the day with a typical café pattern until hourly till data exists.
- Only runs recorded as decisions are stored. A decision can't yet be marked reverted or dropped from the screens (the database allows it).
- The comparison checks one average week against the engine's weekly range. Seasonality (December vs March) is not modelled, so a check-in across holidays can land outside for reasons no assumption explains.
- Check-in numbers are not yet fed back into the profile; they are stored as `actual.*` facts so a later part can calibrate customer numbers from them.
