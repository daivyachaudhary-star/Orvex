-- Private company dashboard (/company): users, reviews, money in, money out, profit.
-- Not tied to Orvex: every row belongs to a `company`, and only its members can read it. Orvex is the
-- first company; its user numbers are read live from this database (source = 'orvex').
--
-- Nobody can make themselves a member from the app: company_member has no insert policy. Add the first
-- member by hand in the Supabase SQL editor (see README, "Company dashboard").

create table public.company (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 120),
  currency   char(3) not null default 'EUR',
  timezone   text not null default 'Europe/Tallinn',
  -- Where live user numbers come from. Null = nothing connected, and the dashboard says so.
  source     text unique check (source in ('orvex')),
  created_at timestamptz not null default now()
);

create table public.company_member (
  company_id uuid not null references public.company (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  primary key (company_id, user_id)
);

create function public.is_company_member(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.company_member m where m.company_id = p_company and m.user_id = auth.uid());
$$;

-- Money in and out, typed in by a member. Profit is always in minus out, never stored.
create table public.company_money (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.company (id) on delete cascade,
  day        date not null,
  direction  text not null check (direction in ('in', 'out')),
  amount     numeric(12, 2) not null check (amount > 0),
  label      text not null check (length(trim(label)) between 1 and 120),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index company_money_idx on public.company_money (company_id, day desc);

-- Reviews. app: written by a signed-in user in the app. manual: a member typed in one they got elsewhere.
create table public.company_review (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.company (id) on delete cascade,
  origin      text not null check (origin in ('app', 'manual')),
  author_id   uuid references auth.users (id) on delete cascade,
  author_name text check (length(author_name) <= 120),
  rating      int not null check (rating between 1 and 5),
  body        text check (length(body) <= 2000),
  created_at  timestamptz not null default now(),
  constraint app_review_has_author check ((origin = 'app') = (author_id is not null)),
  constraint one_review_per_user unique (company_id, author_id)
);

alter table public.company        enable row level security;
alter table public.company_member enable row level security;
alter table public.company_money  enable row level security;
alter table public.company_review enable row level security;

create policy company_read on public.company for select to authenticated using (public.is_company_member(id));
create policy company_member_read on public.company_member for select to authenticated using (user_id = auth.uid());

create policy company_money_read on public.company_money for select to authenticated using (public.is_company_member(company_id));
create policy company_money_add on public.company_money for insert to authenticated
  with check (public.is_company_member(company_id) and created_by = auth.uid());
create policy company_money_delete on public.company_money for delete to authenticated using (public.is_company_member(company_id));

-- A user sees their own review; members see all. App reviews are written only through submit_app_review,
-- and members can remove only the ones they typed in, so a bad review can't be quietly deleted here.
create policy company_review_read on public.company_review for select to authenticated
  using (author_id = auth.uid() or public.is_company_member(company_id));
create policy company_review_add on public.company_review for insert to authenticated
  with check (origin = 'manual' and public.is_company_member(company_id));
create policy company_review_delete on public.company_review for delete to authenticated
  using (origin = 'manual' and public.is_company_member(company_id));

grant select on public.company, public.company_member to authenticated;
grant select, insert, delete on public.company_money, public.company_review to authenticated;

-- One review per user; sending again replaces it. The name shown is the user's business name.
create function public.submit_app_review(p_rating int, p_body text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into v_company from public.company where source = 'orvex';
  if v_company is null then raise exception 'no company to review'; end if;
  insert into public.company_review (company_id, origin, author_id, author_name, rating, body)
    values (v_company, 'app', auth.uid(),
            (select left(b.name, 120) from public.business b where b.owner_id = auth.uid() order by b.created_at desc limit 1),
            p_rating, nullif(trim(p_body), ''))
    on conflict (company_id, author_id) do update
      set rating = excluded.rating, body = excluded.body, author_name = excluded.author_name, created_at = now();
end $$;

-- Everything the dashboard shows, in one call. Members only.
-- For Orvex users it returns counts, plus business name, setup state and dates. Never a business's own
-- numbers, its CHRONOS conversations or an email address.
create function public.company_overview(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c public.company;
  v_today date;
  v_users jsonb;
begin
  if not public.is_company_member(p_company) then
    raise exception 'not a member of this company' using errcode = '42501';
  end if;
  select * into c from public.company where id = p_company;
  v_today := (now() at time zone c.timezone)::date;

  if c.source = 'orvex' then
    with u as (
      -- People who finished signing in at least once. The dashboard's own members are not customers.
      select au.id, au.created_at,
             (select max(e.created_at) from public.activity_event e where e.user_id = au.id) as last_active
      from auth.users au
      where au.last_sign_in_at is not null
        and not exists (select 1 from public.company_member m where m.company_id = c.id and m.user_id = au.id)
    ), latest as (
      select u.*, b.name, b.status from u
      left join lateral (
        select name, status from public.business where owner_id = u.id order by created_at desc limit 1
      ) b on true
    )
    select jsonb_build_object(
      'total', (select count(*) from u),
      'new30', (select count(*) from u where created_at > now() - interval '30 days'),
      'active7', (select count(*) from u where last_active > now() - interval '7 days'),
      'active30', (select count(*) from u where last_active > now() - interval '30 days'),
      'setUp', (select count(*) from latest where status = 'active'),
      'byWeek', (
        select jsonb_agg(jsonb_build_object('week', w::date, 'n',
                 (select count(*) from u where date_trunc('week', u.created_at at time zone c.timezone) = w)) order by w)
        from generate_series(date_trunc('week', v_today::timestamp) - interval '11 weeks', date_trunc('week', v_today::timestamp), interval '1 week') w
      ),
      'recent', coalesce((
        select jsonb_agg(jsonb_build_object('name', r.name, 'status', r.status,
                 'joined', (r.created_at at time zone c.timezone)::date,
                 'lastActive', (r.last_active at time zone c.timezone)::date) order by r.created_at desc)
        from (select * from latest order by created_at desc limit 20) r
      ), '[]'::jsonb)
    ) into v_users;
  end if;

  return jsonb_build_object(
    'today', v_today,
    'users', v_users,
    'money', jsonb_build_object(
      'entries', (select count(*) from public.company_money where company_id = c.id),
      'totalIn', (select coalesce(sum(amount), 0) from public.company_money where company_id = c.id and direction = 'in'),
      'totalOut', (select coalesce(sum(amount), 0) from public.company_money where company_id = c.id and direction = 'out'),
      'byMonth', (
        select jsonb_agg(jsonb_build_object('month', m::date,
                 'in', (select coalesce(sum(amount), 0) from public.company_money where company_id = c.id and direction = 'in' and date_trunc('month', day::timestamp) = m),
                 'out', (select coalesce(sum(amount), 0) from public.company_money where company_id = c.id and direction = 'out' and date_trunc('month', day::timestamp) = m)) order by m)
        from generate_series(date_trunc('month', v_today::timestamp) - interval '5 months', date_trunc('month', v_today::timestamp), interval '1 month') m
      )
    ),
    'reviews', (
      select jsonb_build_object('count', count(*), 'average', round(avg(rating), 1))
      from public.company_review where company_id = c.id
    )
  );
end $$;

revoke execute on function public.is_company_member(uuid), public.submit_app_review(int, text), public.company_overview(uuid) from anon, public;
grant execute on function public.is_company_member(uuid), public.submit_app_review(int, text), public.company_overview(uuid) to authenticated;

insert into public.company (name, source) values ('Orvex', 'orvex');
