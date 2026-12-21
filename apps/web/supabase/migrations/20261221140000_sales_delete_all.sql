-- "Delete all recorded sales" on /sales.
-- 1. Owners may clear their own per-sale tap log. Taps stay append-only for everyday use (no update).
-- 2. The activity log gets a new kind, sales_deleted, so the wipe itself stays on record.
-- Apply after 20261214000000_daily_sales.sql and 20261217000000_activity_log.sql.

create policy sale_event_remove on public.sale_event for delete to authenticated
  using (public.owns_business(business_id));
grant delete on public.sale_event to authenticated;

alter table public.activity_event drop constraint if exists activity_event_kind_check;
alter table public.activity_event add constraint activity_event_kind_check check (kind in (
  'fact_edited', 'menu_saved', 'price_changed', 'simulation_run', 'decision_recorded', 'check_in_recorded', 'sales_saved',
  'sales_deleted'  -- every recorded sale removed by the owner
));
