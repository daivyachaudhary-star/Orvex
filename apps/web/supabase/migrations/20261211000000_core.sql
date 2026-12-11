-- Orvex core schema v1. Industry-agnostic: nothing here is café-specific.
-- Industry detail lives in `fact` rows (key/value with provenance), not in columns,
-- so a new industry needs new fact keys and an engine, not a migration.

create type fact_source as enum ('verified', 'user_provided', 'default', 'simulated');

-- ---------------------------------------------------------------- business
create table public.business (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  -- e.g. cafe_restaurant, retail, salon_beauty. Free text on purpose: new industries need no migration.
  industry       text not null check (industry ~ '^[a-z][a-z0-9_]*$'),
  -- Which family of engine fits: capacity_service, unit_retail, subscription, project_hourly. Null = none yet.
  economic_model text check (economic_model ~ '^[a-z][a-z0-9_]*$'),
  country        char(2),
  currency       char(3) not null default 'EUR',
  timezone       text,
  -- onboarding: started; active: profile complete; waitlist: industry not supported yet
  status         text not null default 'onboarding' check (status in ('onboarding', 'active', 'waitlist')),
  created_at     timestamptz not null default now()
);
create index business_owner_idx on public.business (owner_id);

-- True when the signed-in user owns the business. SECURITY DEFINER so policies on child
-- tables can call it without recursing into business's own policies.
create function public.owns_business(p_business uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.business b where b.id = p_business and b.owner_id = auth.uid());
$$;

-- ---------------------------------------------------------------- location
create table public.location (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business (id) on delete cascade,
  name        text not null,
  city        text,
  country     char(2),
  created_at  timestamptz not null default now()
);
create index location_business_idx on public.location (business_id);

-- ---------------------------------------------------------------- offering (menu item, service, plan...)
create table public.offering (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business (id) on delete cascade,
  location_id uuid references public.location (id) on delete cascade,
  name        text not null,
  category    text,
  unit_price  numeric(12, 2),
  created_at  timestamptz not null default now()
);
create index offering_business_idx on public.offering (business_id);

-- ---------------------------------------------------------------- goal
create table public.goal (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.business (id) on delete cascade,
  kind         text not null check (kind ~ '^[a-z][a-z0-9_]*$'),
  note         text,
  target_value numeric,
  target_unit  text,
  created_at   timestamptz not null default now()
);
create index goal_business_idx on public.goal (business_id);

-- ---------------------------------------------------------------- decision (used by the decision log, Part 4)
create table public.decision (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business (id) on delete cascade,
  title       text not null,
  description text,
  status      text not null default 'considering' check (status in ('considering', 'decided', 'reverted', 'dropped')),
  decided_on  date,
  created_at  timestamptz not null default now()
);
create index decision_business_idx on public.decision (business_id);

-- ---------------------------------------------------------------- fact
-- One number (or small JSON value) about the business, with where it came from.
-- Versioned, never overwritten: a new value supersedes the old row, so a past
-- simulation can always be re-run against the facts it used.
create table public.fact (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.business (id) on delete cascade,
  location_id   uuid references public.location (id) on delete cascade,
  key           text not null check (key ~ '^[a-z][a-z0-9_.]*$'),
  value         jsonb not null,
  unit          text not null,
  source        fact_source not null,
  basis         text,
  as_of         date,
  version       int not null check (version >= 1),
  recorded_by   uuid default auth.uid(),
  recorded_at   timestamptz not null default now(),
  superseded_at timestamptz,
  -- An engine output is never stored back as a fact about the business.
  constraint fact_not_simulated check (source <> 'simulated'),
  -- An assumption must say what it is based on.
  constraint fact_default_has_basis check (source <> 'default' or (basis is not null and length(trim(basis)) > 0)),
  constraint fact_version_unique unique nulls not distinct (business_id, location_id, key, version)
);
create unique index fact_one_current_idx on public.fact (business_id, location_id, key) nulls not distinct
  where superseded_at is null;

-- Facts are append-only: the only allowed change is stamping superseded_at once.
create function public.fact_guard_update() returns trigger language plpgsql as $$
begin
  if old.superseded_at is not null then
    raise exception 'fact % is already superseded and cannot change', old.id;
  end if;
  if (new.business_id, new.location_id, new.key, new.value, new.unit, new.source, new.basis, new.as_of,
      new.version, new.recorded_by, new.recorded_at)
     is distinct from
     (old.business_id, old.location_id, old.key, old.value, old.unit, old.source, old.basis, old.as_of,
      old.version, old.recorded_by, old.recorded_at) then
    raise exception 'facts are versioned: record a new version instead of editing fact %', old.id;
  end if;
  return new;
end $$;
create trigger fact_guard_update before update on public.fact
  for each row execute function public.fact_guard_update();

create view public.current_fact with (security_invoker = true) as
  select * from public.fact where superseded_at is null;

-- Record a new version of a fact; the previous current version is superseded.
-- SECURITY INVOKER: row-level security still decides who may do this.
create function public.record_fact(
  p_business uuid, p_key text, p_value jsonb, p_unit text, p_source fact_source,
  p_basis text default null, p_as_of date default null, p_location uuid default null
) returns public.fact
language plpgsql security invoker set search_path = public as $$
declare
  v_next int;
  r public.fact;
begin
  perform pg_advisory_xact_lock(hashtext(p_business::text || coalesce(p_location::text, '') || p_key));
  select coalesce(max(version), 0) + 1 into v_next from public.fact
    where business_id = p_business and location_id is not distinct from p_location and key = p_key;
  update public.fact set superseded_at = now()
    where business_id = p_business and location_id is not distinct from p_location and key = p_key
      and superseded_at is null;
  insert into public.fact (business_id, location_id, key, value, unit, source, basis, as_of, version)
    values (p_business, p_location, p_key, p_value, p_unit, p_source, p_basis, p_as_of, v_next)
    returning * into r;
  return r;
end $$;

-- Many facts in one call and one transaction. p_facts: [{key, value, unit, source, basis?, asOf?}]
create function public.record_facts(p_business uuid, p_facts jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare
  f jsonb;
  n int := 0;
begin
  for f in select * from jsonb_array_elements(p_facts) loop
    perform public.record_fact(
      p_business, f ->> 'key', f -> 'value', f ->> 'unit', (f ->> 'source')::fact_source,
      f ->> 'basis', (f ->> 'asOf')::date, null);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- row-level security
alter table public.business enable row level security;
alter table public.location enable row level security;
alter table public.offering enable row level security;
alter table public.goal     enable row level security;
alter table public.decision enable row level security;
alter table public.fact     enable row level security;

create policy business_owner on public.business for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy location_owner on public.location for all to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));
create policy offering_owner on public.offering for all to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));
create policy goal_owner on public.goal for all to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));
create policy decision_owner on public.decision for all to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));

-- Facts: read, add and supersede only. No delete policy, so facts cannot be deleted
-- except by deleting the whole business.
create policy fact_read on public.fact for select to authenticated using (public.owns_business(business_id));
create policy fact_add on public.fact for insert to authenticated with check (public.owns_business(business_id));
create policy fact_supersede on public.fact for update to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));

grant select, insert, update, delete on public.business, public.location, public.offering, public.goal, public.decision
  to authenticated;
grant select, insert, update on public.fact to authenticated;
grant select on public.current_fact to authenticated;
grant execute on function public.record_fact(uuid, text, jsonb, text, fact_source, text, date, uuid) to authenticated;
grant execute on function public.record_facts(uuid, jsonb) to authenticated;
grant execute on function public.owns_business(uuid) to authenticated;
revoke execute on function public.record_fact(uuid, text, jsonb, text, fact_source, text, date, uuid) from anon, public;
revoke execute on function public.record_facts(uuid, jsonb) from anon, public;
