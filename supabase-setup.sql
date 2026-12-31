-- ============================================================
-- Mess Management App — Supabase setup
-- Supabase Dashboard → SQL Editor → New query → পুরোটা paste → Run
-- একবার চালালেই হবে। আবার চালালেও ডাটা নষ্ট হবে না।
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- মূল table: প্রতি mess room = এক row ----------
-- data (jsonb) = পুরো room-এর state (members, meals, bazar, deposits, bills...)
-- Admin password hash কখনোই এখানে পাঠানো হবে না (app strip করে পাঠাবে)।
create table if not exists public.mess_rooms (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid()
              references auth.users (id) on delete cascade,
  name        text not null,
  share_code  text not null unique
              default upper(substring(encode(gen_random_bytes(8), 'hex') from 1 for 12)),
  data        jsonb not null default '{}'::jsonb,
  version     bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists mess_rooms_owner_idx
  on public.mess_rooms (owner_id);

-- ---------- updated_at auto ----------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists mess_rooms_touch on public.mess_rooms;
create trigger mess_rooms_touch
  before update on public.mess_rooms
  for each row execute function public.touch_updated_at();

-- ---------- Row Level Security ----------
alter table public.mess_rooms enable row level security;

-- Login ছাড়া (anon) table-এ সরাসরি কোনো access নেই।
revoke all on public.mess_rooms from anon;
grant select, insert, update, delete on public.mess_rooms to authenticated;

-- শুধু নিজের room-ই দেখা / বানানো / বদলানো / মোছা যাবে (Admin = owner)।
drop policy if exists "owner select" on public.mess_rooms;
create policy "owner select" on public.mess_rooms
  for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "owner insert" on public.mess_rooms;
create policy "owner insert" on public.mess_rooms
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "owner update" on public.mess_rooms;
create policy "owner update" on public.mess_rooms
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "owner delete" on public.mess_rooms;
create policy "owner delete" on public.mess_rooms
  for delete to authenticated
  using (owner_id = auth.uid());

-- ---------- Member view: share code দিয়ে শুধু পড়া ----------
-- সদস্যদের account লাগবে না। সঠিক 12-অক্ষরের code দিলে শুধু ওই
-- room-এর হিসাব ফেরত আসবে; edit করার কোনো পথ নেই।
-- password hash জাতীয় field থাকলেও এখানে বাদ দিয়ে পাঠানো হয়।
create or replace function public.get_room_by_share_code(code text)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select jsonb_build_object(
           'id',         r.id,
           'name',       r.name,
           'data',       r.data
                         - 'adminPasswordHash'
                         - 'adminPassHash'
                         - 'passwordHash',
           'version',    r.version,
           'updated_at', r.updated_at
         )
  from public.mess_rooms r
  where r.share_code = upper(trim(code))
  limit 1;
$$;

revoke all on function public.get_room_by_share_code(text) from public;
grant execute on function public.get_room_by_share_code(text)
  to anon, authenticated;

-- ---------- Realtime (ঐচ্ছিক): Admin-এর অন্য device-এ live update ----------
do $$
begin
  alter publication supabase_realtime add table public.mess_rooms;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

-- ============================================================
-- যাচাই (Run-এর পর নিচের query চালিয়ে দেখতে পারেন):
--   select tablename, rowsecurity from pg_tables
--   where tablename = 'mess_rooms';        -- rowsecurity = true
-- ============================================================
