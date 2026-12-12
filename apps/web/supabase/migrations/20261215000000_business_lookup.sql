-- "Find my business" at sign-up. Apply after the other migrations, in name order.
-- Only what the owner confirmed on "Is this you?" is stored, with where it came from.

-- The company the owner picked from the Estonian business register.
alter table public.business
  add column registry_code text check (registry_code ~ '^[0-9]{8}$'),
  add column legal_name text check (legal_name is null or length(trim(legal_name)) > 0),
  add column legal_address text,
  -- Day the register was read. Null with a registry code would mean "typed by the owner" (not used yet).
  add column register_checked_on date,
  add constraint business_register_pair check ((registry_code is null) = (legal_name is null));

-- Places the owner picked from a map. The screens still use one location; the others are kept for later.
alter table public.location
  add column address    text,
  add column lat        double precision check (lat between -90 and 90),
  add column lon        double precision check (lon between -180 and 180),
  -- osm = OpenStreetMap, google = Google Places. Null = typed by the owner.
  add column found_via  text check (found_via in ('osm', 'google')),
  -- OSM "node/123" / "way/456", or a Google place id.
  add column found_ref  text check (found_ref is null or length(found_ref) <= 300),
  add column found_on   date,
  add column is_primary boolean not null default false,
  add constraint location_found_pair check ((found_via is null) = (found_ref is null));
create unique index location_one_primary_idx on public.location (business_id) where is_primary;
