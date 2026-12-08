-- Nudges towards whole food and the protein target. What the person cares about most (asked once in the app, so
-- the reasons given speak to it), and the 7-day experiment they chose: one small "if…, then…" action, checked off
-- day by day, then their own week before and after it. Only the person's own profile changes; nothing syncs.

alter table public.profiles
  add column if not exists food_driver text check (food_driver in ('weight', 'energy', 'health', 'strength')),
  -- { action, start: 'YYYY-MM-DD', checks: { 'YYYY-MM-DD': true|false }, snoozed_until?: 'YYYY-MM-DD',
  --   past?: [{ action, start, done }] }
  add column if not exists experiment jsonb check (experiment is null or jsonb_typeof(experiment) = 'object'),
  -- The person turned these nudges off (Settings).
  add column if not exists nudges_off boolean not null default false;
