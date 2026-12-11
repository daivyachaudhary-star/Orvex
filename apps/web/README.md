# Web app (Part 2)

Next.js 16 + Supabase. Owner signs in with an email link, picks their business type, answers about ten questions, and gets a business profile where every number is tagged **You told us**, **Assumed** or **Verified**.

```
supabase/migrations/   core schema (industry-agnostic) + row-level security
src/app/theme.css      ALL colours, radii and the accent. Change the look here.
src/i18n/              en.ts (source), et.ts, ru.ts. Same keys enforced by TypeScript and a test.
src/lib/onboarding/    industries list; café answers → facts → engine input
src/lib/store/         data access: Supabase, or in-memory demo store
src/components/ui/     small shadcn-style components (Button, Card, Segmented, SourceBadge…)
```

## Run it

From the repo root: `npm install`, then `npm run dev` and open http://localhost:3000.

With no Supabase values set the app runs in **demo mode**: no login, data kept in memory, lost on restart. A banner says so.

Tests: `npm test` (from `apps/web`) runs the migration on an in-process Postgres (PGlite) and checks versioning, provenance rules and row-level security; plus onboarding, store and translation tests.

## Connect Supabase

1. In the Supabase dashboard: **SQL Editor → New query**, paste the whole of `supabase/migrations/20261211000000_core.sql`, **Run**.
2. **Authentication → URL Configuration**: set Site URL to the app's address and add `<address>/auth/callback` to Redirect URLs.
3. **Project Settings → API**: copy the Project URL and the `anon` `public` key into the hosting environment (or `.env.local` locally) as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and set `NEXT_PUBLIC_SITE_URL`. See `.env.example`.

Never use the `service_role` key in this app. The `anon` key is safe in the browser because row-level security limits every user to their own business.

## Data model in one paragraph

`business` (industry is free text, so a new industry needs no migration) → `location`, `offering`, `goal`, `decision`, and `fact`. A fact is one value with a unit and a source (`verified` / `user_provided` / `default`; `simulated` is refused). A `default` must say what it is based on. Facts are append-only: `record_fact()` adds a new version and marks the old one superseded, so a past simulation can always be re-run on the numbers it used. `current_fact` shows the latest version of each.

## Known gaps

- Estonian and Russian text is a draft by Claude: have a native speaker read it before real owners see it.
- Regional defaults are placeholders, labelled as such. Only Estonia and a generic EU set exist.
- Customers are spread over the day with a typical café pattern until hourly till data exists.
- No way yet to edit a fact after onboarding (comes with the simulation screens in Part 3).
