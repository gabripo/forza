-- Meals from Apple Health (the iPhone Shortcut, e.g. Build With Science+ food) are synced like those from
-- Health Connect: they are changed in the food app, so the family coach cannot change them here either.
create or replace function public.family_change_meal(p_id uuid, p_meal jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.food_logs;
  v_items jsonb := p_meal -> 'items';
  num numeric[];
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  select * into f from public.food_logs where id = p_id;
  if not found then
    raise exception 'not_found';
  end if;
  if f.source in ('health_connect', 'apple_health') or (f.source = 'import' and f.origin is not null) then
    raise exception 'synced_meal';
  end if;
  if coalesce(p_meal ->> 'meal', '') not in ('breakfast', 'lunch', 'snack', 'dinner')
     or jsonb_typeof(v_items) is distinct from 'array' or jsonb_array_length(v_items) > 60 then
    raise exception 'bad_meal';
  end if;
  num := array[
    least(20000, greatest(0, coalesce((p_meal ->> 'kcal')::numeric, 0))),
    least(5000, greatest(0, coalesce((p_meal ->> 'protein_g')::numeric, 0))),
    least(5000, greatest(0, coalesce((p_meal ->> 'carbs_g')::numeric, 0))),
    least(5000, greatest(0, coalesce((p_meal ->> 'fat_g')::numeric, 0))),
    least(5000, greatest(0, coalesce((p_meal ->> 'fiber_g')::numeric, 0))),
    least(5000, greatest(0, coalesce((p_meal ->> 'sugar_g')::numeric, 0)))];
  update public.food_logs set
    meal = p_meal ->> 'meal',
    title = left(coalesce(nullif(trim(p_meal ->> 'title'), ''), f.title), 120),
    items = v_items,
    kcal = num[1], protein_g = num[2], carbs_g = num[3], fat_g = num[4], fiber_g = num[5], sugar_g = num[6],
    salt_g = least(999, greatest(0, (p_meal ->> 'salt_g')::numeric)),
    satfat_g = least(5000, greatest(0, (p_meal ->> 'satfat_g')::numeric)),
    score_fat_loss = null,
    score_muscle_gain = null
  where id = p_id;
end;
$$;
revoke execute on function public.family_change_meal(uuid, jsonb) from public, anon;
grant execute on function public.family_change_meal(uuid, jsonb) to authenticated;
