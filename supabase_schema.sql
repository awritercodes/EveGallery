-- EveGallery Supabase PostgreSQL Schema ($0 Free Tier & 3-Tier RBAC Expansion)
-- Run this script in the Supabase SQL Editor (https://supabase.com/dashboard).
-- Re-run it when applying schema updates to an existing project.

-- Extensions
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. PROFILES TABLE (Supports Superadmin, Admin coordinators & Member students)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'member' check (role in ('superadmin', 'admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If upgrading an existing schema where role check only allowed ('admin', 'member'), widen it cleanly:
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('superadmin', 'admin', 'member'));

-- Automatically provision a profile whenever a new Auth user signs up.
-- Promotes the primary owner email to 'superadmin'; all other signups default to 'member'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when lower(coalesce(new.email, '')) = 'lets.get.rusty.3@gmail.com' then 'superadmin'
      else 'member'
    end
  )
  on conflict (id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helper functions used across RLS policies to verify Superadmin and Admin privileges safely
create or replace function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'superadmin'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'superadmin')
  );
$$;

-- ============================================================================
-- 2. EVENTS TABLE (Dual-Track Timeline, Calendar & Pending Approval Queue)
-- ============================================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 140),
  organizing_club text not null check (char_length(organizing_club) between 2 and 100),
  event_type text not null check (event_type in ('Hackathon', 'Seminar', 'Workshop', 'Competition', 'Cultural', 'Other')),
  mode text not null check (mode in ('In-Person', 'Online')),
  start_date date not null,
  end_date date,
  time_string text not null default 'TBD' check (char_length(time_string) <= 60),
  registration_deadline text,
  fee_display text not null default '---' check (char_length(fee_display) <= 40),
  fee_type text not null default 'unspecified' check (fee_type in ('free', 'paid', 'unspecified')),
  fee_amount_nrs numeric(10, 2),
  venue text,
  registration_link text,
  guidelines_link text,
  poster_url text,
  description text,
  notes text,
  status text not null default 'pending_approval' check (status in ('approved', 'pending_approval', 'rejected')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_events_status_start_date on public.events (status, start_date desc);
create index if not exists idx_events_created_by on public.events (created_by);

-- ============================================================================
-- 3. USER EVENT TRACKING TABLE (Per-user Registered / Attended Flags)
-- ============================================================================
create table if not exists public.user_event_tracking (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  registered boolean not null default false,
  attended boolean not null default false,
  notes text,
  updated_at timestamptz not null default now(),
  unique (user_id, event_id)
);

create index if not exists idx_tracking_user_event on public.user_event_tracking (user_id, event_id);

-- ============================================================================
-- 4. MEMORIES TABLE (Hall of Memories Personal Diary & Multi-Photo Archive)
-- ============================================================================
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete set null,
  event_title text not null check (char_length(event_title) between 2 and 140),
  organizing_club text not null check (char_length(organizing_club) between 2 and 100),
  event_type text not null check (event_type in ('Hackathon', 'Seminar', 'Workshop', 'Competition', 'Cultural', 'Other')),
  event_date text not null check (char_length(event_date) between 2 and 40),
  reflection text not null check (char_length(reflection) between 2 and 2000),
  photo_urls text[] not null default '{}',
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  highlight_metric text,
  photographer text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_memories_visibility_created_at on public.memories (visibility, created_at desc);

-- ============================================================================
-- 5. SHARED UPDATED_AT TRIGGER
-- ============================================================================
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_events_updated_at on public.events;
create trigger trg_events_updated_at
  before update on public.events
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_tracking_updated_at on public.user_event_tracking;
create trigger trg_tracking_updated_at
  before update on public.user_event_tracking
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_memories_updated_at on public.memories;
create trigger trg_memories_updated_at
  before update on public.memories
  for each row execute function public.touch_updated_at();

-- ============================================================================
-- 6. ROW-LEVEL SECURITY (RLS) POLICIES (3-Tier RBAC)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.user_event_tracking enable row level security;
alter table public.memories enable row level security;

-- PROFILES POLICIES (Only Superadmins can view all profiles or promote/demote roles)
drop policy if exists "Users can view own profile or admin views all" on public.profiles;
create policy "Users can view own profile or admin views all"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can update own full_name without escalating role" on public.profiles;
create policy "Users can update own full_name without escalating role"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "Admins can manage all profiles" on public.profiles;
drop policy if exists "Superadmins manage all profiles and roles" on public.profiles;
create policy "Superadmins manage all profiles and roles"
  on public.profiles for all
  using (public.is_superadmin())
  with check (public.is_superadmin());

-- EVENTS POLICIES
drop policy if exists "Public reads approved events; admins and authors see own pending" on public.events;
create policy "Public reads approved events; admins and authors see own pending"
  on public.events for select
  using (
    status = 'approved'
    or public.is_admin()
    or (auth.uid() is not null and created_by = auth.uid())
  );

drop policy if exists "Anyone can submit pending posters; admins can publish directly" on public.events;
create policy "Anyone can submit pending posters; admins can publish directly"
  on public.events for insert
  with check (
    (public.is_admin() and status in ('approved', 'pending_approval', 'rejected'))
    or (
      status = 'pending_approval'
      and (created_by is null or created_by = auth.uid())
    )
  );

drop policy if exists "Admins can update any event; authors can edit own pending drafts" on public.events;
create policy "Admins can update any event; authors can edit own pending drafts"
  on public.events for update
  using (
    public.is_admin()
    or (auth.uid() is not null and created_by = auth.uid() and status = 'pending_approval')
  )
  with check (
    public.is_admin()
    or (auth.uid() is not null and created_by = auth.uid() and status = 'pending_approval')
  );

drop policy if exists "Admins can delete events" on public.events;
drop policy if exists "Superadmins delete any event; authors withdraw own pending" on public.events;
create policy "Superadmins delete any event; authors withdraw own pending"
  on public.events for delete
  using (
    public.is_superadmin()
    or (auth.uid() is not null and created_by = auth.uid() and status = 'pending_approval')
  );

-- USER EVENT TRACKING POLICIES (Multi-student isolated per user_id)
drop policy if exists "Users read only their own event tracking" on public.user_event_tracking;
create policy "Users read only their own event tracking"
  on public.user_event_tracking for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert only their own event tracking" on public.user_event_tracking;
create policy "Users insert only their own event tracking"
  on public.user_event_tracking for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update only their own event tracking" on public.user_event_tracking;
create policy "Users update only their own event tracking"
  on public.user_event_tracking for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete only their own event tracking" on public.user_event_tracking;
create policy "Users delete only their own event tracking"
  on public.user_event_tracking for delete
  using (auth.uid() = user_id or public.is_superadmin());

-- MEMORIES POLICIES (Public diary visible to all; admins create/edit; superadmins hold delete power)
drop policy if exists "Public reads public memories; admin reads all including private" on public.memories;
create policy "Public reads public memories; admin reads all including private"
  on public.memories for select
  using (visibility = 'public' or public.is_admin());

drop policy if exists "Only admins can insert memories" on public.memories;
create policy "Only admins can insert memories"
  on public.memories for insert
  with check (public.is_admin());

drop policy if exists "Only admins can update memories" on public.memories;
create policy "Only admins can update memories"
  on public.memories for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Only admins can delete memories" on public.memories;
drop policy if exists "Only superadmins can delete memories" on public.memories;
create policy "Only superadmins can delete memories"
  on public.memories for delete
  using (public.is_superadmin());

-- ============================================================================
-- 7. CLUB LOGOS TABLE (Pre-configured & custom SVG emblems for poster recognition)
-- ============================================================================
create table if not exists public.club_logos (
  id text primary key,
  club_name text not null check (char_length(club_name) between 2 and 100),
  aliases text[] not null default '{}',
  svg_markup text,
  logo_url text,
  visual_description text not null default '',
  is_preconfigured boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_club_logos_updated_at on public.club_logos;
create trigger trg_club_logos_updated_at
  before update on public.club_logos
  for each row execute function public.touch_updated_at();

alter table public.club_logos enable row level security;

drop policy if exists "Public reads club logos" on public.club_logos;
create policy "Public reads club logos"
  on public.club_logos for select
  using (true);

drop policy if exists "Authenticated members and admins insert club logos" on public.club_logos;
create policy "Authenticated members and admins insert club logos"
  on public.club_logos for insert
  with check (
    auth.uid() is not null
    and (created_by is null or created_by = auth.uid())
  );

drop policy if exists "Creators and admins update club logos" on public.club_logos;
create policy "Creators and admins update club logos"
  on public.club_logos for update
  using (public.is_admin() or created_by = auth.uid())
  with check (public.is_admin() or created_by = auth.uid());

drop policy if exists "Creators and admins delete club logos" on public.club_logos;
create policy "Creators and admins delete club logos"
  on public.club_logos for delete
  using (public.is_admin() or created_by = auth.uid());

-- Atomically clear archive records after verifying the caller is a Superadmin.
create or replace function public.clear_evegallery_archive()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_superadmin() then
    raise exception 'Superadmin access required to clear the archive'
      using errcode = '42501';
  end if;

  delete from public.user_event_tracking where id is not null;
  delete from public.memories where id is not null;
  delete from public.events where id is not null;
end;
$$;

revoke all on function public.clear_evegallery_archive() from public, anon, authenticated;
grant execute on function public.clear_evegallery_archive() to authenticated;

