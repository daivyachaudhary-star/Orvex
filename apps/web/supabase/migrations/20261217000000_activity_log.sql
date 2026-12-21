-- Activity log: what happened in a business, in order. "Price of Latte changed", "simulation run",
-- "decision recorded", "profile number edited". Apply after the earlier migrations, in name order.
--
-- It is an audit trail, so it is append-only: the owner can read and add events for their own
-- business, but nobody can change or delete one (there are no update or delete grants, and a
-- trigger refuses updates even for roles that have them). Deleting the business deletes its log.
--
-- Each event says where its numbers came from (source), so the screens can label it the same way
-- as everything else: user_provided (the owner did or typed it), simulated (the engine), verified
-- (a connected system), default (our assumption).

create table public.activity_event (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business (id) on delete cascade,
  user_id     uuid not null default auth.uid(),
  kind        text not null check (kind in (
                'fact_edited',        -- the owner replaced a profile number
                'menu_saved',         -- items added to or removed from the menu
                'price_changed',      -- a menu item's price changed
                'simulation_run',     -- a what-if ran on the owner's numbers
                'decision_recorded',  -- a decision went into the decision log
                'check_in_recorded',  -- actual numbers entered at a decision's check-in
                'sales_saved'         -- a day's sales typed in or a till file uploaded
              )),
  -- owner: the owner did it themselves · chronos: the owner confirmed something CHRONOS proposed.
  actor       text not null default 'owner' check (actor in ('owner', 'chronos')),
  source      text not null check (source in ('verified', 'user_provided', 'default', 'simulated')),
  -- What changed, in a small fixed shape per kind (see lib/activity/types.ts). Capped so a row stays small.
  detail      jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and octet_length(detail::text) <= 8000),
  created_at  timestamptz not null default clock_timestamp()
);
create index activity_event_business_idx on public.activity_event (business_id, created_at desc);

alter table public.activity_event enable row level security;

create policy activity_read on public.activity_event for select to authenticated
  using (public.owns_business(business_id));
create policy activity_add on public.activity_event for insert to authenticated
  with check (user_id = auth.uid() and public.owns_business(business_id));

grant select, insert on public.activity_event to authenticated;

create function public.activity_append_only() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'the activity log is append-only';
end $$;
create trigger activity_event_append_only before update on public.activity_event
  for each row execute function public.activity_append_only();
