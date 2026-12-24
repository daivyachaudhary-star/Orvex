# Legal texts and compliance checklist

**These are drafts written by Claude, not legal advice.** Have an Estonian lawyer review them before you charge anyone money. No set of documents makes a business impossible to sue; the goal is to have no good grounds for a claim and to limit the damage if one comes.

## Where things are

```
src/legal/content/{en,et,ru}.ts   the Terms, Privacy Policy and Cookie Notice (English is the source)
src/legal/company.ts              company name, registry code, address, email: PLACEHOLDERS
src/legal/versions.ts             version of each text + the "draft" banner flag
supabase/migrations/20261213000000_legal_acceptance.sql   acceptance record (append-only, server-stamped)
```

Pages: `/legal/terms`, `/legal/privacy`, `/legal/cookies` (public), `/legal/accept` (after sign-in).

How acceptance works: after the first sign-in, and again whenever `TERMS_VERSION` or `PRIVACY_VERSION` changes, the proxy sends the user to `/legal/accept`. They tick two boxes (accept the Terms for their business; confirm they are a business, not a consumer). The database stores the user, both versions, the language and the time; the user id and time are set by the database, so the browser cannot forge them, and rows cannot be edited or deleted by users. Until a row exists for the current versions, every page except the landing page, sign-in and the legal pages is blocked. If the check fails (for example the migration isn't applied), access is blocked, not allowed. Demo mode records acceptance in memory but does not enforce it.

To change a text: edit all three languages, bump the version in `versions.ts`, and everyone accepts again on their next visit.

## Compliance checklist

Done = in the code now. Open = still to do, mostly outside the code.

| Area | Item | State |
|---|---|---|
| Honesty | Every number labelled verified / you told us / assumed / simulated; simulations shown as ranges | Done (Part 2) |
| Honesty | Terms say simulations are estimates, not predictions or advice; no guaranteed results; footer says so on every page | Done |
| Honesty | Marketing (site, ads, posts) never says "predict", "guarantee" or "X% more profit" | Open: a habit, not code |
| Contract | Terms of Service, B2B only, Estonian law, Harju County Court, liability cap, 30-day notice of changes | Done (draft) |
| Contract | Clickwrap acceptance with version + timestamp, re-acceptance on new versions | Done |
| Contract | Lawyer review (liability cap, English-prevails clause, Art. 28 terms, retention periods) | Open |
| Contract | Native speaker check of Estonian and Russian texts | Open |
| Company | Register an OÜ and fill in `company.ts` | Open: before charging money |
| Company | Register for VAT once taxable turnover passes the threshold (€40,000 a year since 2025), or earlier voluntarily | Open |
| Company | Professional liability insurance once there are paying customers | Open: recommended |
| GDPR | Collect only what's needed: email + business figures; no passwords, no payment data | Done |
| GDPR | Privacy Policy with roles, legal bases, sub-processors, retention, rights, complaint to AKI | Done (draft) |
| GDPR | Data in the EU: Supabase project in Ireland (eu-west-1) | Done |
| GDPR | Each account sees only its own data (row-level security, tested) | Done (Part 2) |
| GDPR | Sign data processing agreements: Supabase, hosting provider, AI provider; confirm AI provider does not train on or keep data | Open |
| GDPR | Name the hosting provider and AI provider in the Privacy Policy | Open: placeholders in the text |
| GDPR | Privacy Policy: say that a menu photo the owner uploads at sign-up or on /menu is sent to the AI provider to read item names and prices, is not stored by us, and that only the items the owner confirms are saved (the current AI text covers only assistant questions). Bump versions.ts when changed. | Open |
| GDPR | Business lookup at sign-up: Privacy Policy says the typed name and town go to the e-Business Register and OpenStreetMap (and Google only if `GOOGLE_PLACES_API_KEY` is set), and what is stored. Version bumped to 2026-12-12-draft | Done (draft) |
| Licences | Lookup credits shown on the "Is this you?" screen: e-Business Register (CC BY 4.0), OpenStreetMap (ODbL, links to /copyright), Google Maps when on. Nominatim usage policy: max 1 request/second, identifying User-Agent, results cached 24 h, search only on a button/step, not as-you-type | Done |
| Licences | Google Places terms: don't keep Google content (hours, address) beyond what the terms allow. Read the current Maps Platform terms before setting `GOOGLE_PLACES_API_KEY`; for Google places we store only the place id, the name and the town, plus opening hours as the owner's own checked answer | Open: only if Google is turned on |
| GDPR | Saved CHRONOS conversations (every question and answer, per user, migration `20261216000000_chronos_chats.sql`): Privacy Policy lists them under data collected and retention; only the user who wrote them can read them (row-level security, tested); each conversation has a delete button that removes it and its messages at once. `PRIVACY_VERSION` bumped to 2026-12-13-draft, so everyone accepts again | Done (draft) |
| GDPR | Activity log (migration `20261217000000_activity_log.sql`): records what the owner did in the app (profile edits, prices, simulations, decisions, check-ins, sales entry) with the user id and time. Append-only, readable only by the business owner, deleted with the business. Privacy Policy should list it under data collected and retention before real cafés use it | To do |
| GDPR | Company dashboard and reviews (migration `20261224120000_company_dashboard.sql`): dashboard members see each user's business name, setup state, sign-up date and last active date (no email, no business figures, no CHRONOS conversations), and the rating and comment a user sends, with their business name. Deleted with the account. Privacy Policy should list both, with legal basis and retention, before real cafés use it | To do |
| GDPR | Answer access / export / deletion requests within one month | Open: manual by email for now; a self-serve "export" and "delete account" button is a good later step |
| GDPR | One-page record of processing activities (what, why, where, how long) | Open |
| GDPR | Breach plan: who checks, notify the Data Protection Inspectorate within 72 hours, tell affected customers | Open |
| Cookies | Only strictly necessary cookies; font self-hosted; no banner needed | Done. Adding analytics later means adding a consent banner first |
| Security | Passwordless email sign-in; anon key only in the app; HTTPS from the host | Done |
| Security | Turn on 2FA for GitHub, Supabase and hosting accounts; use your own SMTP sender for sign-in emails before launch | Open |
| AI | CHRONOS must clearly tell users they are talking to an AI (EU AI Act Art. 50, applies from 2 Aug 2026) and label AI answers | Open: when CHRONOS is built. Terms section 5 already covers it |
| AI | Built-in mode (no AI key set) sends nothing outside the app; the CHRONOS screen says no AI is connected | Done |
| AI | Groq (optional, `CHRONOS_PROVIDER=groq`): US company, free tier rate-limited. For the owner's own testing only. Before real customers' data goes there: name Groq in the Privacy Policy, check its data retention and training terms, sign its DPA | Open |
| AI | Google Gemini (optional, `CHRONOS_PROVIDER=gemini` + `GEMINI_API_KEY`): sends the business profile and simulation results to Google. Gemini API terms (checked 2026-12-13, ai.google.dev/gemini-api/terms): on unpaid services Google may use prompts and answers to improve its products and human reviewers may read them, BUT for a developer in the EEA, Switzerland or the UK the paid-service data terms apply to all use, free tier included; and an app made available to users in the EEA "may use only Paid Services". So the free tier is for the owner's own testing only. Before any real café uses it: turn on billing for the key's Google Cloud project (paid tier, prompts not used to improve products, processed under Google's data processing addendum, still logged for a limited time for abuse checks), name Google as AI provider in the Privacy Policy and bump `PRIVACY_VERSION`. The Privacy Policy currently says the AI provider does not train on the data: true on the paid tier and for EEA developers, so keep billing on and re-check the terms before launch | Open |
