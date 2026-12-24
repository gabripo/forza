-- Everyone in the family can log meals for the others, and copy and paste whole meals between people, not only the
-- family coach: whoever cooks, or is at the table with someone who does not log. As before, the meal goes into the other person's own food log, marked with who
-- logged it, and that person can change or delete it like any meal of theirs. Whoever logged it can correct it or
-- take it out; meals someone logged themselves stay theirs. Changing meals others logged themselves,
-- the alerts and the kilograms stay with the family coach.

-- Who can log for the others: anyone of the family with a profile set up. The app asks this too, so on a database
-- without it only the family coach is offered to.
create function public.can_log_for_family()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_family_coach() or public.is_family_member();
$$;
revoke execute on function public.can_log_for_family() from public, anon;
grant execute on function public.can_log_for_family() to authenticated;

-- Meals logged for someone: written, read, corrected and taken out by whoever logged them, nobody else's.
drop policy "family coach: meals logged for others" on public.food_logs;
create policy "family: meals logged for others" on public.food_logs for all to authenticated
  using (logged_by = (select auth.uid()) and (select public.can_log_for_family()))
  with check (logged_by = (select auth.uid()) and (select public.can_log_for_family()));

-- The meal's photo goes into that person's folder (only a folder of someone in the family), so their app shows it.
drop policy "food photos: family coach write" on storage.objects;
create policy "food photos: family write" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'food-photos'
    and (select public.can_log_for_family())
    and (storage.foldername(name))[1] in (select p.id::text from public.family_people() p));

-- The foods of a meal logged for someone count as used by that person, whoever logs it.
create or replace function public.remember_foods_for(p_user uuid, p_foods jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is distinct from (select auth.uid()) and not public.can_log_for_family() then
    raise exception 'not_allowed';
  end if;
  perform public.remember_foods_as(p_user, p_foods);
end;
$$;

-- One meal in full, with the person's name: to copy it (anyone in the family: everyone sees everyone's meals already),
-- or to change it (family_change_meal says who can). What only its person, the coach and whoever logged it need stays
-- out for the others: the photo, the AI's notes and the scores.
create or replace function public.family_meal(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r jsonb;
begin
  if not public.can_log_for_family() then
    raise exception 'not_family_member';
  end if;
  select case when f.user_id = (select auth.uid()) or f.logged_by = (select auth.uid()) or public.is_family_coach() then to_jsonb(f)
      else to_jsonb(f) - array['photo_path', 'ai_notes', 'score_fat_loss', 'score_muscle_gain', 'checked_at'] end
    || jsonb_build_object('person', p.display_name) into r
  from public.food_logs f join public.profiles p on p.id = f.user_id
  where f.id = p_id;
  return r;
end;
$$;

-- Changing a meal of someone: as before for the family coach, and for whoever logged it.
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
  select * into f from public.food_logs where id = p_id;
  -- The same answer for a meal that is not there and one that is not theirs to change: nothing is told apart.
  if not public.is_family_coach() and not (f.logged_by is not distinct from (select auth.uid()) and public.can_log_for_family()) then
    raise exception 'not_family_coach';
  end if;
  if f.id is null then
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
