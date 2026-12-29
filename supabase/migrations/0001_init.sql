-- Aangan: Postgres schema for Supabase Auth, Postgres and private Storage.
-- Apply with `supabase db push` or paste into the Supabase SQL editor.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per Supabase Auth user
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  language text not null default 'en-IN'
    check (language in ('en-IN','hi-IN','bn-IN','ta-IN','te-IN','gu-IN','kn-IN','ml-IN','mr-IN','pa-IN','od-IN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- elders: the parent. No account of their own.
-- ---------------------------------------------------------------------------
create table if not exists public.elders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  relation text not null check (char_length(relation) between 1 and 40),
  language text not null
    check (language in ('en-IN','hi-IN','bn-IN','ta-IN','te-IN','gu-IN','kn-IN','ml-IN','mr-IN','pa-IN','od-IN')),
  last_contact_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists elders_owner_idx on public.elders (owner_id, last_contact_at desc nulls last);

-- ---------------------------------------------------------------------------
-- elder_links: only a SHA-256 token hash is stored, never the token itself.
-- ---------------------------------------------------------------------------
create table if not exists public.elder_links (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references public.elders (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists elder_links_elder_idx on public.elder_links (elder_id, expires_at desc);
create index if not exists elder_links_token_hash_idx on public.elder_links (token_hash);

-- ---------------------------------------------------------------------------
-- messages: member -> elder and elder -> member.
-- step_status stores one status per pipeline step so a failed step can retry.
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references public.elders (id) on delete cascade,
  sender text not null check (sender in ('member', 'elder')),
  audio_path text,
  transcript text,
  translated_text text,
  tts_audio_path text,
  summary text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'ready', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  step_status jsonb not null default '{"transcribe":"pending","translate":"pending","speak":"pending","summarize":"pending","prism":"pending","contact":"pending"}'::jsonb,
  prism_score numeric(5, 4) check (prism_score is null or (prism_score >= 0 and prism_score <= 1)),
  duration_seconds numeric(6, 2) check (duration_seconds is null or duration_seconds >= 0)
);

create index if not exists messages_elder_created_idx on public.messages (elder_id, created_at);
create index if not exists messages_status_idx on public.messages (status);

-- ---------------------------------------------------------------------------
-- reminders: extracted from a message by the summarize step.
-- ---------------------------------------------------------------------------
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references public.elders (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 240),
  due_date date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reminders_elder_done_idx on public.reminders (elder_id, done);
create index if not exists reminders_message_idx on public.reminders (message_id);

-- ---------------------------------------------------------------------------
-- documents: a photographed letter or prescription, read aloud.
-- ---------------------------------------------------------------------------
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references public.elders (id) on delete cascade,
  file_path text not null,
  extracted_text text,
  translated_text text,
  audio_path text,
  title text not null default 'Paper',
  audio_duration numeric(6, 2),
  created_at timestamptz not null default now()
);

create index if not exists documents_elder_created_idx on public.documents (elder_id, created_at desc);

-- ---------------------------------------------------------------------------
-- voices: one opted-in cloned voice per owner.
-- ---------------------------------------------------------------------------
create table if not exists public.voices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  sarvam_voice_id text not null unique,
  consent_at timestamptz not null,
  audio_path text,
  created_at timestamptz not null default now()
);

create index if not exists voices_owner_idx on public.voices (owner_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists elders_set_updated_at on public.elders;
create trigger elders_set_updated_at before update on public.elders
  for each row execute function public.set_updated_at();

drop trigger if exists messages_set_updated_at on public.messages;
create trigger messages_set_updated_at before update on public.messages
  for each row execute function public.set_updated_at();

drop trigger if exists reminders_set_updated_at on public.reminders;
create trigger reminders_set_updated_at before update on public.reminders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Create a profile when a Supabase Auth user is created.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, language)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'language', 'en-IN')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security. The Next.js server uses the service-role key and
-- bypasses RLS; these policies protect the same tables from the browser key.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.elders enable row level security;
alter table public.elder_links enable row level security;
alter table public.messages enable row level security;
alter table public.reminders enable row level security;
alter table public.documents enable row level security;
alter table public.voices enable row level security;

drop policy if exists profiles_own_select on public.profiles;
create policy profiles_own_select on public.profiles for select using (id = auth.uid());
drop policy if exists profiles_own_insert on public.profiles;
create policy profiles_own_insert on public.profiles for insert with check (id = auth.uid());
drop policy if exists profiles_own_update on public.profiles;
create policy profiles_own_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists elders_owner_all on public.elders;
create policy elders_owner_all on public.elders
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists elder_links_owner_all on public.elder_links;
create policy elder_links_owner_all on public.elder_links
  for all
  using (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()));

drop policy if exists messages_owner_all on public.messages;
create policy messages_owner_all on public.messages
  for all
  using (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()));

drop policy if exists reminders_owner_all on public.reminders;
create policy reminders_owner_all on public.reminders
  for all
  using (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()));

drop policy if exists documents_owner_all on public.documents;
create policy documents_owner_all on public.documents
  for all
  using (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from public.elders e where e.id = elder_id and e.owner_id = auth.uid()));

drop policy if exists voices_owner_all on public.voices;
create policy voices_owner_all on public.voices
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Private Storage bucket. No public or anon policies: the server's
-- service-role key signs upload/download URLs. Files are never public.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('aangan', 'aangan', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
