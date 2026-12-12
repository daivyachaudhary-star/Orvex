# Orvex

B2B platform for exploring a business's possible futures. Simulations are labelled as simulations, never predictions; every number carries its source (verified / user_provided / default / simulated).

- `packages/engines`: pure TypeScript simulation engines. Industry-agnostic core plus the first engine, cafe hourly economics. See its README.
- `apps/web`: the web app (Next.js + Supabase): sign-in, adaptive onboarding, business profile, in Estonian, English and Russian. See its README.

npm workspaces: run `npm install` once at the root, then `npm test` runs every package's tests and `npm run dev` starts the app (demo mode until Supabase is configured).

Design doc: architecture v1 (Claude Doc, 11 Dec 2026).

<!-- deploy check 2026-12-12 -->
