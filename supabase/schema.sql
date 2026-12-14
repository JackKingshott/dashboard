-- ════════════════════════════════════════════════════════════════════
--  Scale Storm — database schema
--  Run this once in Supabase → SQL Editor → New query → paste → Run.
--  Safe to re-run: everything uses "if not exists" / "or replace".
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── People & access ────────────────────────────────────────────────
-- The first person to sign up becomes the OWNER. Anyone added later is a
-- MEMBER: they can see the CRM, outreach, tasks and meetings, but never
-- finance, goals, habits or anything personal.

create table if not exists profiles (
  id          uuid primary key references auth.users on delete cascade,
  name        text,
  role        text not null default 'member' check (role in ('owner', 'member')),
  created_at  timestamptz not null default now()
);

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    case when exists (select 1 from profiles where role = 'owner') then 'member' else 'owner' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'owner')
$$;

create or replace function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid())
$$;

create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

-- ─── Settings (per user, key → JSON) ────────────────────────────────
create table if not exists settings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  key         text not null,
  value       jsonb,
  updated_at  timestamptz not null default now(),
  unique (user_id, key)
);

-- ─── CRM ────────────────────────────────────────────────────────────
create table if not exists clients (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid default auth.uid() references auth.users on delete set null,
  name           text not null,
  company        text,
  email          text,
  phone          text,
  billing_type   text not null default 'retainer' check (billing_type in ('retainer', 'project', 'hourly')),
  monthly_fee    numeric(12,2),
  project_value  numeric(12,2),
  hourly_rate    numeric(12,2),
  start_date     date,
  contract_end   date,
  status         text not null default 'active' check (status in ('active', 'paused', 'churned')),
  health         text not null default 'good' check (health in ('good', 'watch', 'at_risk')),
  match_text     text,  -- text that appears on bank payments from this client
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists leads (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid default auth.uid() references auth.users on delete set null,
  name             text not null,           -- person, or the job title for Upwork
  company          text,                    -- company, or the client name for Upwork
  email            text,
  phone            text,
  website          text,                    -- LinkedIn profile / Upwork job link / website
  source           text,                    -- outreach channel id, e.g. 'email', 'upwork', 'linkedin'
  stage            text not null default 'replied',
  value            numeric(12,2),           -- deal value (your bid on Upwork)
  value_type       text not null default 'monthly' check (value_type in ('monthly', 'one_off')),
  next_follow_up   date,
  lost_reason      text,
  notes            text,
  client_id        uuid references clients on delete set null,
  campaign         text,                    -- email: campaign / sequence
  template         text,                    -- email: template / angle
  message_type     text,                    -- linkedin: connection / dm / inmail
  connects         integer,                 -- upwork: Connects spent
  sent_at          date,                    -- the day each stage was first reached
  replied_at       date,
  call_at          date,
  proposal_at      date,
  closed_at        date,
  stage_changed_at timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists activities (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid default auth.uid() references auth.users on delete set null,
  lead_id      uuid references leads on delete cascade,
  client_id    uuid references clients on delete cascade,
  type         text not null default 'note' check (type in ('note', 'call', 'email', 'meeting', 'stage')),
  body         text not null,
  occurred_at  timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create table if not exists meetings (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid default auth.uid() references auth.users on delete set null,
  title         text not null,
  lead_id       uuid references leads on delete set null,
  client_id     uuid references clients on delete set null,
  starts_at     timestamptz not null,
  duration_min  integer not null default 30,
  location      text,
  notes         text,
  outcome       text,
  created_at    timestamptz not null default now()
);

create table if not exists tasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references auth.users on delete set null,
  title       text not null,
  notes       text,
  due_date    date,
  priority    text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  done        boolean not null default false,
  done_at     timestamptz,
  client_id   uuid references clients on delete set null,
  lead_id     uuid references leads on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists outreach_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  date          date not null,
  channel       text not null,
  sent          integer not null default 0,
  replies       integer not null default 0,
  calls_booked  integer not null default 0,
  updated_at    timestamptz not null default now(),
  unique (user_id, date, channel)
);

-- ─── Finance ────────────────────────────────────────────────────────
create table if not exists categories (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  scope           text not null check (scope in ('business', 'personal')),
  name            text not null,
  kind            text not null check (kind in ('income', 'expense', 'transfer')),  -- transfers are ignored in profit & loss
  color           text,
  budget_monthly  numeric(12,2),
  sort            integer not null default 0,
  archived        boolean not null default false,
  created_at      timestamptz not null default now()
);

create table if not exists transactions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  scope         text not null check (scope in ('business', 'personal')),
  date          date not null,
  amount        numeric(12,2) not null,  -- positive = money in, negative = money out
  description   text,
  counterparty  text,
  reference     text,
  category_id   uuid references categories on delete set null,
  client_id     uuid references clients on delete set null,
  source        text not null default 'manual' check (source in ('manual', 'csv', 'starling')),
  external_id   text,
  notes         text,
  created_at    timestamptz not null default now(),
  unique (user_id, scope, external_id)
);
create index if not exists transactions_date_idx on transactions (scope, date desc);

create table if not exists category_rules (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  scope        text not null check (scope in ('business', 'personal')),
  match        text not null,
  category_id  uuid references categories on delete cascade,
  client_id    uuid references clients on delete cascade,
  created_at   timestamptz not null default now()
);

create table if not exists subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  scope        text not null check (scope in ('business', 'personal')),
  name         text not null,
  amount       numeric(12,2) not null,
  cycle        text not null default 'monthly' check (cycle in ('weekly', 'monthly', 'yearly')),
  next_date    date,
  category_id  uuid references categories on delete set null,
  active       boolean not null default true,
  notes        text,
  created_at   timestamptz not null default now()
);

create table if not exists savings_goals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  name         text not null,
  target       numeric(12,2) not null,
  saved        numeric(12,2) not null default 0,
  target_date  date,
  color        text,
  created_at   timestamptz not null default now()
);

create table if not exists net_worth_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null,
  kind        text not null check (kind in ('asset', 'liability')),
  grp         text not null default 'cash',
  balance     numeric(14,2) not null default 0,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create table if not exists net_worth_snapshots (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  month        date not null,  -- first day of the month
  assets       numeric(14,2) not null,
  liabilities  numeric(14,2) not null,
  unique (user_id, month)
);

-- ─── Goals, habits & check-ins ──────────────────────────────────────
create table if not exists goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  title       text not null,
  metric      text not null default 'manual',  -- 'manual' or an automatic metric id
  target      numeric(14,2) not null,
  current     numeric(14,2) not null default 0, -- used when metric = 'manual'
  unit        text,
  deadline    date,
  done        boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists habits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null,
  type        text not null default 'check' check (type in ('check', 'time', 'number')),
  target      text,       -- '06:00' for time habits, a number for number habits
  direction   text not null default 'at_least' check (direction in ('at_least', 'at_most')),
  unit        text,
  sort        integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists habit_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  habit_id    uuid not null references habits on delete cascade,
  date        date not null,
  value       text,
  success     boolean not null default false,
  unique (habit_id, date)
);

create table if not exists checkins (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  date          date not null,
  completed_at  timestamptz not null default now(),
  note          text,
  unique (user_id, date)
);

-- ─── Notes ──────────────────────────────────────────────────────────
create table if not exists notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  scope       text not null default 'business' check (scope in ('business', 'personal')),
  title       text not null default '',
  body        text not null default '',
  pinned      boolean not null default false,
  client_id   uuid references clients on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists notes_updated_idx on notes (updated_at desc);

-- ─── Weekly routines (e.g. Friday bookkeeping) ──────────────────────
create table if not exists routines (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  title       text not null,
  weekday     integer not null check (weekday between 0 and 6),  -- 0 = Sunday … 5 = Friday
  link        text,
  notes       text,
  active      boolean not null default true,
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists routine_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  routine_id  uuid not null references routines on delete cascade,
  week        date not null,  -- Monday of the week it was done
  done_at     timestamptz not null default now(),
  unique (routine_id, week)
);

-- ─── Row level security ─────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','settings','clients','leads','activities','meetings','tasks','outreach_logs',
    'categories','transactions','category_rules','subscriptions','savings_goals',
    'net_worth_items','net_worth_snapshots','goals','habits','habit_logs','checkins','notes','routines','routine_logs'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "access" on %I', t);
  end loop;

  -- Shared business data: every signed-in team member.
  foreach t in array array['clients','leads','activities','meetings','tasks'] loop
    execute format('create policy "access" on %I for all using (is_member()) with check (is_member())', t);
  end loop;

  -- Owner-only finance (business + personal) and settings of your own.
  foreach t in array array['categories','transactions','category_rules','subscriptions'] loop
    execute format('create policy "access" on %I for all using (is_owner() and user_id = auth.uid()) with check (is_owner() and user_id = auth.uid())', t);
  end loop;

  -- Strictly personal: only ever the person who created it.
  foreach t in array array['settings','outreach_logs','savings_goals','net_worth_items','net_worth_snapshots',
                           'goals','habits','habit_logs','checkins','routines','routine_logs'] loop
    execute format('create policy "access" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

create policy "access" on profiles for select using (is_member());
-- Notes: business notes are shared with the team; personal notes are only ever yours.
drop policy if exists "access" on notes;
create policy "access" on notes for all
  using (user_id = auth.uid() or (scope = 'business' and is_member()))
  with check (user_id = auth.uid() or (scope = 'business' and is_member()));
drop policy if exists "update self" on profiles;
create policy "update self" on profiles for update using (id = auth.uid()) with check (id = auth.uid() and role = my_role());

-- ─── Upgrades (safe to re-run) ──────────────────────────────────────
-- v2: outreach CRM per channel. Adds stage dates + channel fields to leads.
alter table leads add column if not exists campaign text;
alter table leads add column if not exists template text;
alter table leads add column if not exists message_type text;
alter table leads add column if not exists connects integer;
alter table leads add column if not exists sent_at date;
alter table leads add column if not exists replied_at date;
alter table leads add column if not exists call_at date;
alter table leads add column if not exists proposal_at date;
alter table leads add column if not exists closed_at date;
alter table leads drop constraint if exists leads_stage_check;
update leads set stage = 'replied' where stage = 'lead';
alter table leads add constraint leads_stage_check check (stage in ('sent', 'replied', 'call', 'proposal', 'won', 'lost'));
alter table leads alter column stage set default 'replied';
create index if not exists leads_source_idx on leads (source, stage);
