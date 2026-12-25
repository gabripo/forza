-- The family coach can turn off someone's own food logging (Food → bottom of the page, in the coach's app): from
-- then on only the family coach adds, changes or deletes that person's meals; the person still sees them, their
-- targets and their day, read-only. Their app hides the ways to log, and meals from other apps (Health Connect,
-- Apple Health, Build With Science) are no longer brought in. Turned on again the same way; nothing is deleted.

alter table public.profiles add column if not exists food_logging_off boolean not null default false;

-- Only the family coach changes it (through set_food_logging below), or Forza! Coach with the service key: the
-- person's own profile update cannot turn it back on.
create function public.food_logging_off_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.food_logging_off is distinct from old.food_logging_off
     and (select auth.uid()) is not null and not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  return new;
end;
$$;
create trigger profiles_food_logging_off before update of food_logging_off on public.profiles
  for each row execute function public.food_logging_off_guard();

-- The rule itself, on every write to food_logs made from the app (security definer functions included): while a
-- person's food logging is off, only the family coach writes their meals. The scores worked out on the phone for
-- meals logged by the coach, and "looked at" marks, may still be saved. Writes without a signed-in person
-- (Forza! Coach, the server functions, an account being deleted) are not touched.
create function public.food_logs_logging_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
begin
  if (select auth.uid()) is null or public.is_family_coach()
     or not exists (select 1 from public.profiles p where p.id = owner and p.food_logging_off) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and new.user_id = old.user_id
     and (to_jsonb(new) - array['score_fat_loss', 'score_muscle_gain', 'checked_at'])
       = (to_jsonb(old) - array['score_fat_loss', 'score_muscle_gain', 'checked_at']) then
    return new;
  end if;
  raise exception 'food_logging_off';
end;
$$;
create trigger food_logs_logging_off before insert or update or delete on public.food_logs
  for each row execute function public.food_logs_logging_off();

-- For the family coach: everyone else in the family, and whether they log their own food.
create function public.family_food_logging()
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
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'off', p.food_logging_off) order by p.display_name)
    from public.profiles p
    where p.id <> (select auth.uid()) and p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.family_food_logging() from public, anon;
grant execute on function public.family_food_logging() to authenticated;

-- The family coach turns someone's own food logging on or off (never their own).
create function public.set_food_logging(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  if p_user is null or p_on is null or p_user = (select auth.uid()) then
    raise exception 'bad_person';
  end if;
  update public.profiles set food_logging_off = not p_on where id = p_user and onboarded_at is not null;
  if not found then
    raise exception 'bad_person';
  end if;
end;
$$;
revoke execute on function public.set_food_logging(uuid, boolean) from public, anon;
grant execute on function public.set_food_logging(uuid, boolean) to authenticated;

-- Sharing a meal: someone whose food logging is off is not offered to the others (only the coach adds their
-- meals), and is to the family coach, who logs for them.
create or replace function public.family_people()
returns table (id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name from public.profiles p
  where p.display_name <> '' and (not p.food_logging_off or public.is_family_coach())
  order by p.display_name;
$$;
