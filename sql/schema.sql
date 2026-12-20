-- =========================================================================
-- SHIFTPRO cloud schema (Supabase / Postgres)
-- -------------------------------------------------------------------------
-- One table holds every synced record. Each row belongs to one signed-in
-- user (auth.uid()), and RLS makes sure nobody can read or write anyone
-- else's rows.
--
--   kind      which local collection the record belongs to:
--             settings    -> one row, rec_key = 'singleton'
--             attendance  -> one row per date,  rec_key = 'YYYY-MM-DD'
--             schedule    -> one row per date,  rec_key = 'YYYY-MM-DD'
--             shifts      -> one row per shift type, rec_key = shift id
--             adjustments -> one row per adjustment, rec_key = item id
--             leave       -> one row, rec_key = 'singleton'
--             wallet      -> one row, rec_key = 'singleton' (wallet settings)
--             wallet_item -> one row per wallet, rec_key = wallet id
--             wallet_tx   -> one row per transaction, rec_key = tx id
--   rec_key   the natural key inside that collection
--   data      the record itself, exactly as the app stores it locally
--   deleted   soft delete, so a delete on one device reaches the others
--   updated_at kept by the database, used as the sync cursor
-- =========================================================================

create table if not exists public.shiftpro_records (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('settings','attendance','schedule','shifts','adjustments','leave','wallet','wallet_item','wallet_tx')),
  rec_key    text        not null,
  data       jsonb       not null default '{}'::jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, rec_key)
);

create index if not exists shiftpro_records_sync_idx
  on public.shiftpro_records (user_id, updated_at);

-- updated_at is always the database's clock, never the device's.
create or replace function public.shiftpro_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists shiftpro_touch on public.shiftpro_records;
create trigger shiftpro_touch
  before insert or update on public.shiftpro_records
  for each row execute function public.shiftpro_touch_updated_at();

-- Row level security: every row is private to its owner.
alter table public.shiftpro_records enable row level security;

drop policy if exists "shiftpro read own"   on public.shiftpro_records;
drop policy if exists "shiftpro insert own" on public.shiftpro_records;
drop policy if exists "shiftpro update own" on public.shiftpro_records;
drop policy if exists "shiftpro delete own" on public.shiftpro_records;

create policy "shiftpro read own"
  on public.shiftpro_records for select
  to authenticated
  using (auth.uid() = user_id);

create policy "shiftpro insert own"
  on public.shiftpro_records for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "shiftpro update own"
  on public.shiftpro_records for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "shiftpro delete own"
  on public.shiftpro_records for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.shiftpro_records to authenticated;
