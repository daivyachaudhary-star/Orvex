-- Daily sales and leftovers per product, plus the product list (menu) they refer to.
-- Industry-agnostic: any business that sells countable things can use it.
-- Apply after 20261211000000_core.sql. Independent of the decision-log migration.

-- ---------------------------------------------------------------- offering: the product/menu list
alter table public.offering
  -- Prepared before it is sold (pastries, sandwiches), so leftovers can happen.
  add column made_ahead  boolean not null default true,
  add column position    int not null default 0,
  -- Archived products keep their sales history but leave the menu.
  add column archived_at timestamptz,
  add constraint offering_name_not_blank check (length(trim(name)) > 0),
  add constraint offering_price_not_negative check (unit_price is null or unit_price >= 0),
  -- Lets daily_sales prove its product belongs to the same business.
  add constraint offering_id_business_unique unique (id, business_id);
create unique index offering_live_name_idx on public.offering (business_id, lower(trim(name))) where archived_at is null;

-- ---------------------------------------------------------------- daily_sales
-- One row per product per day. Re-entering a day replaces the row (owners correct typos);
-- every change keeps who and when, and where the numbers came from.
create table public.daily_sales (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.business (id) on delete cascade,
  offering_id  uuid not null,
  day          date not null,
  sold         int not null check (sold >= 0 and sold <= 100000),
  -- Left unsold at closing. Null = not counted (or made to order).
  unsold       int check (unsold is null or (unsold >= 0 and unsold <= 100000)),
  -- manual: typed in · csv: a till export file the owner uploaded · till: sent by a connected till.
  origin       text not null check (origin in ('manual', 'csv', 'till')),
  -- Same labels as facts. Only a connected till counts as verified; anything a person typed
  -- or uploaded is user_provided (a file can be edited before upload).
  source       fact_source not null,
  recorded_by  uuid default auth.uid(),
  recorded_at  timestamptz not null default now(),
  constraint daily_sales_product_fk foreign key (offering_id, business_id)
    references public.offering (id, business_id) on delete cascade,
  constraint daily_sales_one_per_day unique (offering_id, day),
  constraint daily_sales_source_matches_origin check (
    (origin = 'till' and source = 'verified') or (origin <> 'till' and source = 'user_provided')
  )
);
create index daily_sales_business_day_idx on public.daily_sales (business_id, day);

alter table public.daily_sales enable row level security;

create policy daily_sales_read on public.daily_sales for select to authenticated
  using (public.owns_business(business_id));
-- Owners add and correct their own numbers, but cannot label them as coming from a till:
-- till rows are written server-side by a connector, never from the browser.
create policy daily_sales_add on public.daily_sales for insert to authenticated
  with check (public.owns_business(business_id) and origin <> 'till');
create policy daily_sales_correct on public.daily_sales for update to authenticated
  using (public.owns_business(business_id)) with check (public.owns_business(business_id) and origin <> 'till');
create policy daily_sales_remove on public.daily_sales for delete to authenticated
  using (public.owns_business(business_id));

grant select, insert, update, delete on public.daily_sales to authenticated;

-- ---------------------------------------------------------------- sale_event: "enter with each sale" mode
-- One row per tap, with its time, so hourly demand can be learned later. Append-only:
-- an undo is a row with qty -1. Each tap also moves that day's daily_sales total, which the
-- end-of-day screen can still correct.
create table public.sale_event (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business (id) on delete cascade,
  offering_id uuid not null,
  at          timestamptz not null default now(),
  -- The business's local calendar day of `at`.
  day         date not null,
  qty         int not null check (qty <> 0 and qty between -1000 and 1000),
  recorded_by uuid default auth.uid(),
  constraint sale_event_product_fk foreign key (offering_id, business_id)
    references public.offering (id, business_id) on delete cascade
);
create index sale_event_business_day_idx on public.sale_event (business_id, day);

alter table public.sale_event enable row level security;
create policy sale_event_read on public.sale_event for select to authenticated using (public.owns_business(business_id));
create policy sale_event_add on public.sale_event for insert to authenticated with check (public.owns_business(business_id));
grant select, insert on public.sale_event to authenticated;

-- Record one tap (or an undo with p_qty = -1) and return the day's new total for that product.
-- SECURITY INVOKER: row-level security decides whose products can be sold.
create function public.record_sale(p_offering uuid, p_qty int default 1) returns int
language plpgsql security invoker set search_path = public as $$
declare
  v_biz  uuid;
  v_tz   text;
  v_day  date;
  v_sold int;
begin
  select o.business_id, coalesce(b.timezone, 'Europe/Tallinn') into v_biz, v_tz
    from public.offering o join public.business b on b.id = o.business_id
   where o.id = p_offering and o.archived_at is null;
  if v_biz is null then
    raise exception 'unknown product';
  end if;
  v_day := (now() at time zone v_tz)::date;
  insert into public.sale_event (business_id, offering_id, day, qty) values (v_biz, p_offering, v_day, p_qty);
  insert into public.daily_sales (business_id, offering_id, day, sold, unsold, origin, source)
    values (v_biz, p_offering, v_day, greatest(p_qty, 0), null, 'manual', 'user_provided')
  on conflict (offering_id, day) do update
    set sold = greatest(0, public.daily_sales.sold + p_qty), origin = 'manual', source = 'user_provided', recorded_at = now()
  returning sold into v_sold;
  return v_sold;
end $$;
grant execute on function public.record_sale(uuid, int) to authenticated;
revoke execute on function public.record_sale(uuid, int) from anon, public;
