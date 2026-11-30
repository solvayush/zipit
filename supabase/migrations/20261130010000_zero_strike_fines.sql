-- Begin charging on activation day. Earlier challenge history keeps its original totals.
create table public.challenge_schedule (
  effective_date date primary key,
  challenge_weekday integer not null check (challenge_weekday between 0 and 6)
);
insert into public.challenge_schedule (effective_date, challenge_weekday)
select (now() at time zone 'Asia/Kolkata')::date,
  coalesce((select challenge_weekday from public.challenge_settings where id = 'challenge'), 5);
alter table public.challenge_schedule enable row level security;
revoke all on public.challenge_schedule from anon, authenticated;
