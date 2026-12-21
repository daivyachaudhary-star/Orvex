-- Ingredient cost of one item, if the owner knows it. Optional: when it is missing the app estimates
-- it from the profile's food cost share and labels it as an estimate. Never filled in by the app.
-- Prices stay nullable in the table for older rows; the app now requires one on every save.
-- Apply after 20261214000000_daily_sales.sql.

alter table public.offering
  add column if not exists unit_cost numeric(12, 2)
    constraint offering_cost_range check (unit_cost is null or (unit_cost >= 0 and unit_cost <= 10000));
