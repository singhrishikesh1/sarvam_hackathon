-- Aangan security hardening: database-backed rate limits and consent records.

-- ---------------------------------------------------------------------------
-- Rate limits. One row per bucket and fixed window. Buckets are hashed/opaque
-- strings such as "user:<uuid>:message", "token:<hmac>:reply", "ip:<hmac>:view".
-- No raw IP address or elder token is stored here.
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  expires_at timestamptz not null,
  primary key (bucket, window_start)
);

create index if not exists rate_limits_expires_idx on public.rate_limits (expires_at);

alter table public.rate_limits enable row level security;
-- No policies: only the service-role server and the security-definer function
-- below may touch this table.

create or replace function public.consume_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window_start timestamptz;
  v_reset timestamptz;
  v_count integer;
begin
  if p_bucket is null or length(p_bucket) = 0 or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit arguments';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_reset := v_window_start + make_interval(secs => p_window_seconds);

  insert into public.rate_limits (bucket, window_start, count, expires_at)
  values (p_bucket, v_window_start, 1, v_reset)
  on conflict (bucket, window_start)
  do update set count = public.rate_limits.count + 1
  returning count into v_count;

  -- Housekeeping: windows older than a day are no longer useful.
  delete from public.rate_limits where expires_at < now() - interval '1 day';

  return query
    select v_count <= p_limit,
           greatest(p_limit - v_count, 0),
           v_reset;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Consent records.
-- member: owner_id set, elder_id null.
-- elder:  owner_id is the family member, elder_id is the parent who consented
--         through their private link.
-- ---------------------------------------------------------------------------
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  elder_id uuid references public.elders (id) on delete cascade,
  subject text not null check (subject in ('member', 'elder')),
  version text not null check (length(version) between 1 and 40),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint consents_subject_target check (
    (subject = 'member' and elder_id is null) or
    (subject = 'elder' and elder_id is not null)
  )
);

create index if not exists consents_owner_idx on public.consents (owner_id, subject, granted_at desc);
create index if not exists consents_elder_idx on public.consents (elder_id, subject, granted_at desc);

-- Only one active consent per member, and one active elder consent per parent.
create unique index if not exists consents_one_active_member
  on public.consents (owner_id) where subject = 'member' and revoked_at is null;
create unique index if not exists consents_one_active_elder
  on public.consents (elder_id) where subject = 'elder' and revoked_at is null;

alter table public.consents enable row level security;

drop policy if exists consents_owner_all on public.consents;
create policy consents_owner_all on public.consents
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
