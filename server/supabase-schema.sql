-- =============================================================================
-- 偷卷不揪 (Toujuan Bujiu) — Plan A Supabase Realtime + Auth Cloud Schema
-- Run this SQL inside your Supabase project's SQL Editor (safe to re-run).
-- Enables multi-device Auth, Postgres study groups/subjects/mind maps, and
-- Realtime Broadcast + Postgres Changes while large assets stay in Cloud Drive.
-- =============================================================================

-- 1. Study Groups (Bamboo Slips)
create table if not exists public.study_groups (
  id text primary key,
  code text unique not null,
  name text not null,
  seal_text text not null default '卷',
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

-- 2. Study Group Members (Real Roster)
create table if not exists public.study_group_members (
  group_id text not null references public.study_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  seal_char text not null default '卷',
  accent_token text not null default 'cinnabar',
  joined_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (group_id, user_id)
);

-- 3. Subject Floating Islands + Lightweight Mind Map JSONB
create table if not exists public.study_subjects (
  id text primary key,
  group_id text not null references public.study_groups (id) on delete cascade,
  name text not null,
  variant_index integer not null default 0,
  pos_x double precision not null default 50,
  pos_y double precision not null default 46,
  mind_map_json jsonb not null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_study_group_members_user on public.study_group_members (user_id);
create index if not exists idx_study_subjects_group on public.study_subjects (group_id);

-- Ensure full row payloads on Realtime UPDATE events
alter table public.study_subjects replica identity full;

-- 4. Row Level Security
alter table public.study_groups enable row level security;
alter table public.study_group_members enable row level security;
alter table public.study_subjects enable row level security;

create or replace function public.is_study_group_member(p_group_id text)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1
    from public.study_group_members
    where group_id = p_group_id
      and user_id = auth.uid()
  );
$$;

drop policy if exists "Members read study_groups" on public.study_groups;
create policy "Members read study_groups"
  on public.study_groups for select
  using (owner_id = auth.uid() or public.is_study_group_member(id));

drop policy if exists "Users create study_groups" on public.study_groups;
create policy "Users create study_groups"
  on public.study_groups for insert
  with check (owner_id = auth.uid());

drop policy if exists "Owners update study_groups" on public.study_groups;
create policy "Owners update study_groups"
  on public.study_groups for update
  using (owner_id = auth.uid());

drop policy if exists "Owners delete study_groups" on public.study_groups;
create policy "Owners delete study_groups"
  on public.study_groups for delete
  using (owner_id = auth.uid());

drop policy if exists "Members read study_group_members" on public.study_group_members;
create policy "Members read study_group_members"
  on public.study_group_members for select
  using (user_id = auth.uid() or public.is_study_group_member(group_id));

drop policy if exists "Users insert own membership" on public.study_group_members;
create policy "Users insert own membership"
  on public.study_group_members for insert
  with check (user_id = auth.uid());

drop policy if exists "Members read study_subjects" on public.study_subjects;
create policy "Members read study_subjects"
  on public.study_subjects for select
  using (public.is_study_group_member(group_id));

drop policy if exists "Members insert study_subjects" on public.study_subjects;
create policy "Members insert study_subjects"
  on public.study_subjects for insert
  with check (public.is_study_group_member(group_id));

drop policy if exists "Members update study_subjects" on public.study_subjects;
create policy "Members update study_subjects"
  on public.study_subjects for update
  using (public.is_study_group_member(group_id));

drop policy if exists "Members delete study_subjects" on public.study_subjects;
create policy "Members delete study_subjects"
  on public.study_subjects for delete
  using (public.is_study_group_member(group_id));

-- 5. Secure Invite-Code Join RPC (lets any authenticated scholar join by 6-char code)
create or replace function public.join_study_group_by_code(
  p_code text,
  p_display_name text,
  p_seal_char text default '卷',
  p_accent_token text default 'mineral-cyan'
)
returns text
language plpgsql
security definer
as $$
declare
  v_group_id text;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED';
  end if;

  select id into v_group_id
  from public.study_groups
  where upper(code) = upper(trim(p_code))
  limit 1;

  if v_group_id is null then
    return null;
  end if;

  insert into public.study_group_members (group_id, user_id, display_name, seal_char, accent_token)
  values (
    v_group_id,
    auth.uid(),
    coalesce(nullif(trim(p_display_name), ''), '共讀書友'),
    coalesce(nullif(left(trim(p_seal_char), 1), ''), '卷'),
    coalesce(nullif(trim(p_accent_token), ''), 'mineral-cyan')
  )
  on conflict (group_id, user_id) do nothing;

  return v_group_id;
end;
$$;

-- 6. Enable Supabase Realtime Broadcast & Postgres Changes (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.study_groups;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.study_group_members;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.study_subjects;
exception when duplicate_object then null;
end $$;

-- 7. Grant authenticated role privileges (RLS policies still enforce per-group membership)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.study_groups to authenticated;
grant select, insert, update, delete on table public.study_group_members to authenticated;
grant select, insert, update, delete on table public.study_subjects to authenticated;
grant execute on function public.is_study_group_member(text) to authenticated;
grant execute on function public.join_study_group_by_code(text, text, text, text) to authenticated;
notify pgrst, 'reload schema';

