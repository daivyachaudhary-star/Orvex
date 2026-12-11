-- Record of each user accepting the Terms of Service and Privacy Policy.
-- Append-only: users can add and read their own rows, never change or delete them.
-- The user id and the time are set by the database, not by the browser, so they can be trusted.
-- Rows are removed with the user's account (on delete cascade), in line with the Privacy Policy.

create table public.legal_acceptance (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  terms_version   text not null check (length(terms_version) between 1 and 64),
  privacy_version text not null check (length(privacy_version) between 1 and 64),
  lang            text not null check (lang in ('et', 'en', 'ru')),
  accepted_at     timestamptz not null default now()
);
create index legal_acceptance_user_idx on public.legal_acceptance (user_id, accepted_at desc);

-- Whatever the client sends, the row belongs to the caller and is stamped with the server's clock.
create function public.legal_acceptance_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.accepted_at := now();
  return new;
end $$;

create trigger legal_acceptance_stamp before insert on public.legal_acceptance
  for each row execute function public.legal_acceptance_stamp();

alter table public.legal_acceptance enable row level security;

create policy legal_acceptance_read on public.legal_acceptance for select to authenticated
  using (user_id = auth.uid());
create policy legal_acceptance_add on public.legal_acceptance for insert to authenticated
  with check (user_id = auth.uid());

grant select, insert on public.legal_acceptance to authenticated;
