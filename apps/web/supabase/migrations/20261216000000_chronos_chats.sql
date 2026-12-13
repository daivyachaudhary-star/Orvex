-- Saved CHRONOS conversations, so an owner can reopen a past chat and carry on.
-- Apply after the earlier migrations, in name order.
--
-- A conversation belongs to one person (user_id) inside one business. Only that person can see,
-- add to or delete it: row-level security checks both the user and that they own the business.
-- Deleting a conversation deletes its messages. Deleting the business deletes everything.

create table public.chronos_chat (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business (id) on delete cascade,
  user_id     uuid not null default auth.uid(),
  -- The first question, shortened. Shown in the history list.
  title       text not null check (length(trim(title)) > 0 and length(title) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index chronos_chat_user_idx on public.chronos_chat (user_id, updated_at desc);

create table public.chronos_message (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chronos_chat (id) on delete cascade,
  user_id    uuid not null default auth.uid(),
  -- user: the owner's question · assistant: CHRONOS's answer · error: the question got no answer.
  role       text not null check (role in ('user', 'assistant', 'error')),
  -- The question text, or the whole answer as the app showed it (text, sources, charts, the
  -- simulations it ran), so a reopened answer looks the same. Capped so one row stays small.
  body       jsonb not null check (octet_length(body::text) <= 200000),
  created_at timestamptz not null default clock_timestamp()
);
create index chronos_message_chat_idx on public.chronos_message (chat_id, created_at);

-- True when the signed-in user wrote this conversation and still owns its business.
create function public.owns_chronos_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.chronos_chat c
     where c.id = p_chat and c.user_id = auth.uid() and public.owns_business(c.business_id)
  );
$$;
revoke execute on function public.owns_chronos_chat(uuid) from anon, public;
grant execute on function public.owns_chronos_chat(uuid) to authenticated;

alter table public.chronos_chat enable row level security;
alter table public.chronos_message enable row level security;

create policy chronos_chat_read on public.chronos_chat for select to authenticated
  using (user_id = auth.uid() and public.owns_business(business_id));
create policy chronos_chat_add on public.chronos_chat for insert to authenticated
  with check (user_id = auth.uid() and public.owns_business(business_id));
-- Only the title and the "last used" time change; the owner and business stay fixed (see trigger).
create policy chronos_chat_touch on public.chronos_chat for update to authenticated
  using (user_id = auth.uid() and public.owns_business(business_id))
  with check (user_id = auth.uid() and public.owns_business(business_id));
create policy chronos_chat_remove on public.chronos_chat for delete to authenticated
  using (user_id = auth.uid() and public.owns_business(business_id));

create policy chronos_message_read on public.chronos_message for select to authenticated
  using (public.owns_chronos_chat(chat_id));
create policy chronos_message_add on public.chronos_message for insert to authenticated
  with check (user_id = auth.uid() and public.owns_chronos_chat(chat_id));
-- Only an answer's body changes, when the owner confirms or dismisses something CHRONOS proposed.
create policy chronos_message_update on public.chronos_message for update to authenticated
  using (public.owns_chronos_chat(chat_id)) with check (public.owns_chronos_chat(chat_id));

grant select, insert, update, delete on public.chronos_chat to authenticated;
grant select, insert, update on public.chronos_message to authenticated;

-- A conversation cannot be moved to another person or business; messages keep their role and chat.
create function public.chronos_keep_owner() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'chronos_chat' then
    if new.user_id <> old.user_id or new.business_id <> old.business_id or new.created_at <> old.created_at then
      raise exception 'a conversation keeps its owner';
    end if;
  else
    if new.user_id <> old.user_id or new.chat_id <> old.chat_id or new.role <> old.role or new.created_at <> old.created_at then
      raise exception 'a message keeps its conversation';
    end if;
  end if;
  return new;
end $$;
create trigger chronos_chat_keep_owner before update on public.chronos_chat
  for each row execute function public.chronos_keep_owner();
create trigger chronos_message_keep_owner before update on public.chronos_message
  for each row execute function public.chronos_keep_owner();
