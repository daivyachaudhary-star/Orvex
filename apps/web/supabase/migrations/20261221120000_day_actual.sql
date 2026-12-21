-- What really happened on a past day, for the backtest: the engine's prediction for that day is
-- set against these numbers. One row per business and day; re-entering a day replaces it.
-- Every number is optional: a blank stays null and is never filled in by the app.
-- Apply after 20261211000000_core.sql.

create table public.day_actual (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.business (id) on delete cascade,
  day           date not null,
  -- Takings incl. VAT. Null = not entered (the sales tracker may give it instead).
  revenue_gross numeric(12, 2) check (revenue_gross is null or (revenue_gross >= 0 and revenue_gross <= 10000000)),
  -- Receipts that day.
  customers     int check (customers is null or (customers >= 0 and customers <= 100000)),
  -- People on shift through the open hours.
  staff         int check (staff is null or (staff >= 0 and staff <= 200)),
  -- Same labels as facts. Typed in by a person = user_provided; verified is kept for a future till connector.
  source        fact_source not null default 'user_provided' check (source in ('user_provided', 'verified')),
  recorded_by   uuid default auth.uid(),
  recorded_at   timestamptz not null default now(),
  constraint day_actual_one_per_day unique (business_id, day),
  constraint day_actual_something check (revenue_gross is not null or customers is not null or staff is not null)
);

alter table public.day_actual enable row level security;

create policy day_actual_read on public.day_actual for select to authenticated
  using (public.owns_business(business_id));
-- Owners add and correct their own days, but cannot label them as verified: that is for a till connector, server-side.
create policy day_actual_add on public.day_actual for insert to authenticated
  with check (public.owns_business(business_id) and source = 'user_provided');
create policy day_actual_correct on public.day_actual for update to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id) and source = 'user_provided');
create policy day_actual_remove on public.day_actual for delete to authenticated
  using (public.owns_business(business_id));

grant select, insert, update, delete on public.day_actual to authenticated;
