-- The family's weight trends, with more for the family coach. Everyone in the family still gets each person's
-- weekly change in % (the shape of the line) and their goal; now also how much they trained over the last 4 weeks
-- (none, some, or regular: 8 workouts or more, twice a week as WHO advises for muscle), so the app can say what a
-- falling weight may mean. Only the family coach also gets the kilograms: each week's average and the weigh-ins.
create or replace function public.family_weight_trends(p_from timestamptz, p_weeks int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach boolean := public.is_family_coach();
  v_to timestamptz;
begin
  if not (v_coach or public.is_family_member()) then
    raise exception 'not_family_member';
  end if;
  if p_from is null or p_weeks is null or p_weeks < 2 or p_weeks > 26 then
    raise exception 'bad_weeks';
  end if;
  v_to := least(now(), p_from + make_interval(days => 7 * p_weeks));
  return coalesce((
    select jsonb_agg(
      jsonb_build_object('id', p.id, 'name', p.display_name, 'goal', p.goal, 'weeks', coalesce(w.weeks, '[]'::jsonb), 'training', t.level)
      order by p.display_name)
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
      select jsonb_agg(
        jsonb_build_object('week', wk.week, 'pct', (round(((wk.kg / f.kg - 1) * 200)::numeric) / 2)::float8, 'n', wk.n)
          -- The kilograms, for the family coach only.
          || case when v_coach then jsonb_build_object('kg', round(wk.kg::numeric, 2)::float8) else '{}'::jsonb end
        order by wk.week) as weeks
      from weekly wk, first f
    ) w on true
    left join lateral (
      select case when count(*) >= 8 then 'regular' when count(*) >= 2 then 'some' else 'none' end as level
      from public.workout_sessions s
      where s.user_id = p.id and s.started_at >= v_to - interval '28 days' and s.started_at < v_to
    ) t on true
    where p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.family_weight_trends(timestamptz, int) from public, anon;
grant execute on function public.family_weight_trends(timestamptz, int) to authenticated;
