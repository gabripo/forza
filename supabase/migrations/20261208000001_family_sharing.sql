-- The whole family sees everyone's food: each person's daily targets and meals, day by day and week by week,
-- read-only. Until now only the family coach did. Logging for someone, changing their meals and pasting stay
-- with the family coach (family_meal, family_change_meal and the rules on food_logs do not change); nothing here
-- writes, so no sync (Health Connect, Build With Science, Forza! Coach) is touched.

-- Someone of the family: signed in, with a profile set up.
create function public.is_family_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and onboarded_at is not null);
$$;
revoke execute on function public.is_family_member() from public, anon;
grant execute on function public.is_family_member() to authenticated;

-- The family on one day, as before, now for everyone in the family.
create or replace function public.family_overview(p_from timestamptz, p_to timestamptz, p_day date)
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
  -- One day (25 hours when the clocks change).
  if p_from is null or p_to is null or p_day is null or p_to <= p_from or p_to - p_from > interval '26 hours' then
    raise exception 'bad_day';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.display_name,
      'goal', p.goal,
      'target', (
        select jsonb_build_object('day', t.day, 'kcal', t.kcal, 'protein_g', t.protein_g, 'carbs_g', t.carbs_g, 'fat_g', t.fat_g)
        from public.target_history t
        where t.user_id = p.id and t.day <= p_day
        order by t.day desc
        limit 1),
      'meals', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', f.id, 'meal', f.meal, 'title', f.title, 'eaten_at', f.eaten_at, 'items', f.items,
          'kcal', f.kcal, 'protein_g', f.protein_g, 'carbs_g', f.carbs_g, 'fat_g', f.fat_g,
          'source', f.source, 'origin', f.origin, 'logged_by', f.logged_by)
          order by f.eaten_at)
        from public.food_logs f
        where f.user_id = p.id and f.eaten_at >= p_from and f.eaten_at < p_to), '[]'::jsonb))
      order by p.display_name)
    from public.profiles p
    where p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;

-- The family over one week, for the weekly bars: each person's targets of those days (and the last one kept
-- before them) and the calories and macros of each meal, light (no foods). The days are made on the phone, in its
-- time zone. p_from, p_to: the week's start and end in the phone's time zone.
-- → [{ id, name, goal, targets: [{ day, kcal, protein_g, carbs_g, fat_g }], meals: [{ eaten_at, kcal, protein_g, carbs_g, fat_g }] }]
create function public.family_week(p_from timestamptz, p_to timestamptz)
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
  -- One week (an hour more or less when the clocks change).
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '8 days' then
    raise exception 'bad_week';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.display_name,
      'goal', p.goal,
      'targets', coalesce((
        select jsonb_agg(jsonb_build_object('day', t.day, 'kcal', t.kcal, 'protein_g', t.protein_g, 'carbs_g', t.carbs_g, 'fat_g', t.fat_g) order by t.day)
        from public.target_history t
        where t.user_id = p.id and t.day <= (p_to::date + 1)
          and t.day >= coalesce((select max(o.day) from public.target_history o where o.user_id = p.id and o.day <= (p_from::date - 1)), p_from::date - 1)), '[]'::jsonb),
      'meals', coalesce((
        select jsonb_agg(jsonb_build_object('eaten_at', f.eaten_at, 'kcal', f.kcal, 'protein_g', f.protein_g, 'carbs_g', f.carbs_g, 'fat_g', f.fat_g) order by f.eaten_at)
        from public.food_logs f
        where f.user_id = p.id and f.eaten_at >= p_from and f.eaten_at < p_to), '[]'::jsonb))
      order by p.display_name)
    from public.profiles p
    where p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.family_week(timestamptz, timestamptz) from public, anon;
grant execute on function public.family_week(timestamptz, timestamptz) to authenticated;
