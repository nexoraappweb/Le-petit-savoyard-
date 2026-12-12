-- À exécuter une fois dans Supabase > SQL Editor
create table if not exists public.bot_messages(
  id bigint generated always as identity primary key,
  conv uuid not null,
  role text not null check(role in('client','bot')),
  body text not null check(char_length(body)<=2000),
  user_id uuid default auth.uid(),
  email text default (auth.jwt()->>'email'),
  created_at timestamptz not null default now());
alter table public.bot_messages enable row level security;
revoke all on public.bot_messages from anon, authenticated;
grant insert(conv,role,body) on public.bot_messages to anon, authenticated;
grant select, delete on public.bot_messages to authenticated;
drop policy if exists bot_ins on public.bot_messages;
drop policy if exists bot_adm on public.bot_messages;
drop policy if exists bot_del on public.bot_messages;
create policy bot_ins on public.bot_messages for insert to anon, authenticated with check(true);
create policy bot_adm on public.bot_messages for select to authenticated using(exists(select 1 from public.admins a where a.user_id=auth.uid()));
create policy bot_del on public.bot_messages for delete to authenticated using(exists(select 1 from public.admins a where a.user_id=auth.uid()));
