-- Run with the Supabase database owner. Application reads and writes use the
-- server-only DATABASE_URL. Browser Auth tokens have no direct table access.
create table public.strike_events (
  id text primary key,
  user_id text not null check (user_id in ('akash', 'ayush', 'rishabh', 'sarvesh', 'hari', 'kedar', 'rohit', 'aleem')),
  event_date date not null,
  reported_by text not null,
  reported_by_email text,
  created_at timestamptz not null default now(),
  reversal_of text references public.strike_events(id) deferrable initially deferred,
  check (reversal_of is null or reversal_of <> id)
);
create index strike_events_date_user_idx on public.strike_events (event_date, user_id);
create index strike_events_created_at_idx on public.strike_events (created_at);
create unique index strike_events_reversal_of_uidx on public.strike_events (reversal_of) where reversal_of is not null;

create table public.recovered_counts (
  event_date date not null,
  user_id text not null check (user_id in ('akash', 'ayush', 'rishabh', 'sarvesh', 'hari', 'kedar', 'rohit', 'aleem')),
  count integer not null check (count > 0),
  latest_event_id text,
  primary key (event_date, user_id)
);

create table public.challenge_settings (
  id text primary key check (id = 'challenge'),
  challenge_weekday integer not null check (challenge_weekday between 0 and 6),
  updated_at timestamptz not null default now(),
  updated_by text not null
);

create table public.push_subscriptions (
  id text primary key,
  user_id text not null check (user_id in ('akash', 'ayush', 'rishabh', 'sarvesh', 'hari', 'kedar', 'rohit', 'aleem')),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

create function public.protect_strike_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Strike history is append-only';
end;
$$;
create trigger strike_history_append_only before update or delete on public.strike_events
for each row execute function public.protect_strike_history();
revoke all on function public.protect_strike_history() from public;

alter table public.strike_events enable row level security;
alter table public.recovered_counts enable row level security;
alter table public.challenge_settings enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.strike_events, public.recovered_counts, public.challenge_settings,
  public.push_subscriptions from anon, authenticated;
