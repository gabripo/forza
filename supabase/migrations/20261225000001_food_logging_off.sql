-- The family coach can turn off food logging by direction, for each other person (Food → bottom of the page, in the
-- coach's app). `profiles.food_logging_off` lists what is off:
--   own          the person adding, changing or deleting meals in their own log (their other apps' meals included)
--   to_others    the person logging, pasting or sharing meals into the others' logs
--   from_others  the others logging, pasting or sharing meals into the person's log
-- The family coach can always log for everyone. Nothing is deleted, and everything can be turned on again.

alter table public.profiles add column if not exists food_logging_off text[] not null default '{}'
  check (food_logging_off <@ array['own', 'to_others', 'from_others']);

-- Only the family coach changes it (through set_food_logging below), or Forza! Coach with the service key: the
-- person's own profile update cannot turn anything back on.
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

-- Whether the signed-in person may not write into this log. Never for the family coach, nor without a signed-in
-- person (Forza! Coach, the server functions, an account being deleted).
create function public.food_logging_blocked(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and not public.is_family_coach() and exists (
    select 1 from public.profiles p
    where case when p_owner = (select auth.uid())
      then p.id = p_owner and 'own' = any (p.food_logging_off)
      else (p.id = (select auth.uid()) and 'to_others' = any (p.food_logging_off))
        or (p.id = p_owner and 'from_others' = any (p.food_logging_off)) end);
$$;
revoke execute on function public.food_logging_blocked(uuid) from public, anon, authenticated;

-- The rule itself, on every write to food_logs made from the app (security definer functions included). Still
-- allowed: the scores worked out on the phone, the "looked at" mark, a link to a meal that is gone (shared_from,
-- cleared by the database itself), and taking back a meal put into someone else's log before.
create function public.food_logs_logging_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  bookkeeping text[] := array['score_fat_loss', 'score_muscle_gain', 'checked_at'];
begin
  if tg_op = 'DELETE' then
    if old.user_id = (select auth.uid()) and public.food_logging_blocked(old.user_id) then
      raise exception 'food_logging_off';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.shared_from is null then
      bookkeeping := bookkeeping || 'shared_from'::text;
    end if;
    if (to_jsonb(new) - bookkeeping) = (to_jsonb(old) - bookkeeping) then
      return new;
    end if;
    if public.food_logging_blocked(old.user_id) then
      raise exception 'food_logging_off';
    end if;
  end if;
  if public.food_logging_blocked(new.user_id) then
    raise exception 'food_logging_off';
  end if;
  return new;
end;
$$;
create trigger food_logs_logging_off before insert or update or delete on public.food_logs
  for each row execute function public.food_logs_logging_off();

-- For the family coach: everyone else in the family, and what is off for them.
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
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'off', to_jsonb(p.food_logging_off)) order by p.display_name)
    from public.profiles p
    where p.id <> (select auth.uid()) and p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.family_food_logging() from public, anon;
grant execute on function public.family_food_logging() to authenticated;

-- The family coach turns one direction on or off for someone (never for themselves).
create function public.set_food_logging(p_user uuid, p_direction text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  if p_direction is null or p_direction not in ('own', 'to_others', 'from_others') or p_on is null then
    raise exception 'bad_direction';
  end if;
  if p_user is null or p_user = (select auth.uid()) then
    raise exception 'bad_person';
  end if;
  update public.profiles
  set food_logging_off = array_remove(food_logging_off, p_direction) || case when p_on then '{}'::text[] else array[p_direction] end
  where id = p_user and onboarded_at is not null;
  if not found then
    raise exception 'bad_person';
  end if;
end;
$$;
revoke execute on function public.set_food_logging(uuid, text, boolean) from public, anon;
grant execute on function public.set_food_logging(uuid, text, boolean) to authenticated;

-- Whose log this person can put a meal into (to log for, paste, share, and the photo's folder): themselves, and the
-- others unless that direction is off. The family coach: everyone.
create or replace function public.family_people()
returns table (id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name from public.profiles p
  where p.display_name <> '' and (p.id = (select auth.uid()) or not public.food_logging_blocked(p.id))
  order by p.display_name;
$$;
