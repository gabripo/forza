-- The family coach sees, in the app, each person's alerts of the last 8 weeks (the same as Forza! Coach's Alerts
-- tab): the cards are worked out on the phone from what the person logged, so this hands the family coach what
-- they are worked out from. Reads only, family coach only; nothing here writes, so no sync is touched.
-- p_user: the person; p_from: the first moment (at most 70 days before now: 8 weeks, and the week the checks look
-- back). → { id, name, goal, sex, experiment, nudges_off, targets: [...], notes: [...], meals: [...] }
create function public.family_alerts(p_user uuid, p_from timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  if p_user is null or p_from is null or p_from < now() - interval '70 days' then
    raise exception 'bad_range';
  end if;
  return (
    select jsonb_build_object(
      'id', p.id,
      'name', p.display_name,
      'goal', p.goal,
      'sex', p.sex,
      'experiment', p.experiment,
      'nudges_off', p.nudges_off,
      'targets', coalesce((
        select jsonb_agg(jsonb_build_object('day', t.day, 'kcal', t.kcal, 'protein_g', t.protein_g, 'carbs_g', t.carbs_g, 'fat_g', t.fat_g) order by t.day)
        from public.target_history t
        where t.user_id = p.id
          and t.day >= coalesce((select max(o.day) from public.target_history o where o.user_id = p.id and o.day <= p_from::date), p_from::date)), '[]'::jsonb),
      'notes', coalesce((
        select jsonb_agg(jsonb_build_object('day', d.day, 'status', d.status))
        from public.food_days d
        where d.user_id = p.id and d.day >= p_from::date), '[]'::jsonb),
      'meals', coalesce((
        select jsonb_agg(jsonb_build_object(
          'eaten_at', f.eaten_at, 'meal', f.meal, 'title', f.title, 'items', f.items,
          'kcal', f.kcal, 'protein_g', f.protein_g, 'carbs_g', f.carbs_g, 'fat_g', f.fat_g,
          'source', f.source, 'origin', f.origin)
          order by f.eaten_at)
        from public.food_logs f
        where f.user_id = p.id and f.eaten_at >= p_from), '[]'::jsonb))
    from public.profiles p
    where p.id = p_user and p.onboarded_at is not null);
end;
$$;
revoke execute on function public.family_alerts(uuid, timestamptz) from public, anon;
grant execute on function public.family_alerts(uuid, timestamptz) to authenticated;
