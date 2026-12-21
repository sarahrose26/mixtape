-- Mixtape database setup.
-- In Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run more than once.

create table if not exists playlists (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Untitled mixtape',
  created_at timestamptz not null default now()
);

-- Archived playlists are hidden from the home screen's main list
alter table playlists add column if not exists archived boolean not null default false;

create table if not exists tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references playlists(id) on delete cascade,
  video_id text not null,            -- the YouTube video the player plays
  title text not null,
  artist text,
  channel text,                      -- older rows only
  thumbnail text,
  added_by text,
  source_service text,               -- where the link came from: spotify, appleMusic, qobuz, youtube…
  source_url text,                   -- the link someone pasted
  services jsonb not null default '{}'::jsonb,  -- "Open in …" links found by Odesli
  needs_check boolean not null default false,   -- matched by title search, or failed to play
  duration_seconds integer,
  position double precision not null default 0,
  created_at timestamptz not null default now()
);

-- Brings an older copy of the table up to date
alter table tracks add column if not exists artist text;
alter table tracks add column if not exists source_service text;
alter table tracks add column if not exists source_url text;
alter table tracks add column if not exists needs_check boolean not null default false;
alter table tracks add column if not exists duration_seconds integer;

create index if not exists tracks_playlist_idx on tracks (playlist_id, position);

-- Let the app's public (anon) key use these two tables.
-- Newer Supabase projects don't allow this until it's granted.
grant usage on schema public to anon;
grant select, insert, update on public.playlists to anon;
grant select, insert, update, delete on public.tracks to anon;

-- Access: anyone with a playlist's link can read and edit it. No accounts.
alter table playlists enable row level security;
alter table tracks enable row level security;

drop policy if exists "playlists open read" on playlists;
drop policy if exists "playlists open insert" on playlists;
drop policy if exists "playlists open update" on playlists;
create policy "playlists open read"   on playlists for select using (true);
create policy "playlists open insert" on playlists for insert with check (true);
create policy "playlists open update" on playlists for update using (true);

drop policy if exists "tracks open read" on tracks;
drop policy if exists "tracks open insert" on tracks;
drop policy if exists "tracks open update" on tracks;
drop policy if exists "tracks open delete" on tracks;
create policy "tracks open read"   on tracks for select using (true);
create policy "tracks open insert" on tracks for insert with check (true);
create policy "tracks open update" on tracks for update using (true);
create policy "tracks open delete" on tracks for delete using (true);

-- Live sync: tell connected browsers when songs change
do $$
begin
  alter publication supabase_realtime add table tracks;
exception when duplicate_object then null;
end $$;
