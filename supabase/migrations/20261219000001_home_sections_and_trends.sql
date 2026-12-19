-- The Home page sections each person hides (Settings → Arrange Home, or Forza! Coach). Null means the default
-- set (shared/home-sections.mjs, `hidden: true`); an empty list shows everything.
alter table public.profiles add column if not exists home_hidden text[];

-- "Energy and weight in detail": a page with the energy used and the weight trend week by week. Off by default;
-- turned on in Settings → Energy and weight in detail, or by the family coach in Forza! Coach.
alter table public.profiles add column if not exists show_energy_trend boolean not null default false;

-- The family's weight trends, without any weight: for each person, the average weight of each week as a change
-- from their first week shown, in % (rounded to 0.5%), and their goal. Everyone in the family can see it, as the
-- family's food; nobody's kilograms leave the database. `p_from` is the Monday the first week starts on (local
-- midnight), `p_weeks` how many weeks (2 to 26).
create or replace function public.family_weight_trends(p_from timestamptz, p_weeks int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_family_coach() or public.is_family_member()) then
    raise exception 'not_family_member';
  end if;
  if p_from is null or p_weeks is null or p_weeks < 2 or p_weeks > 26 then
    raise exception 'bad_weeks';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'goal', p.goal, 'weeks', coalesce(w.weeks, '[]'::jsonb)) order by p.display_name)
    from public.profiles p
    left join lateral (
      with daily as (
        -- The first weigh-in of each day (closest to "morning, fasted"), as the app uses.
        select distinct on (b.measured_at::date) b.measured_at, b.weight_kg
        from public.body_weights b
        where b.user_id = p.id and b.measured_at >= p_from and b.measured_at < p_from + make_interval(days => 7 * p_weeks)
        order by b.measured_at::date, b.measured_at
      ),
      weekly as (
        select floor(extract(epoch from (d.measured_at - p_from)) / (7 * 86400))::int as week, avg(d.weight_kg) as kg, count(*) as n
        from daily d
        group by 1
      ),
      first as (select kg from weekly order by week limit 1)
      select jsonb_agg(jsonb_build_object('week', wk.week, 'pct', (round(((wk.kg / f.kg - 1) * 200)::numeric) / 2)::float8, 'n', wk.n) order by wk.week) as weeks
      from weekly wk, first f
    ) w on true
    where p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.family_weight_trends(timestamptz, int) from public, anon;
grant execute on function public.family_weight_trends(timestamptz, int) to authenticated;
