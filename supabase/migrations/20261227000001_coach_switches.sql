-- Two more things the family coach can turn off for a person, in `profiles.food_logging_off`, next to the directions of
-- food logging.
--   all        everything but the weigh-in: their app shows only "The coach is on vacation" and the weight. On the server: no food logging in any
--              direction and no AI. The other switches keep their place for when it is turned on again.
--   photo_ai   the AI reading a photo of food (a plate, the foods at home, a recipe's ingredients)
-- The rule for the AI is in the food-estimate function, the only way to it. Barcodes, nutrition labels, menus, voice
-- and typing are not touched. A photo estimate counts for whoever takes the photo, also when logging for someone else.

alter table public.profiles drop constraint if exists profiles_food_logging_off_check;
alter table public.profiles add constraint profiles_food_logging_off_check
  check (food_logging_off <@ array['own', 'to_others', 'from_others', 'photo_ai', 'all']);

create or replace function public.food_logging_blocked(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and not public.is_family_coach() and exists (
    select 1 from public.profiles p
    where case when p_owner = (select auth.uid())
      then p.id = p_owner and p.food_logging_off && array['own', 'all']
      else (p.id = (select auth.uid()) and p.food_logging_off && array['to_others', 'all'])
        or (p.id = p_owner and p.food_logging_off && array['from_others', 'all']) end);
$$;

create or replace function public.set_food_logging(p_user uuid, p_direction text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  if p_direction is null or p_direction not in ('own', 'to_others', 'from_others', 'photo_ai', 'all') or p_on is null then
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

-- Nothing is ever off for the family coach: whoever becomes the coach starts with everything on (they could not turn
-- it on again themselves).
create function public.family_coach_all_on()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set food_logging_off = '{}' where id = new.coach_id and food_logging_off <> '{}';
  return new;
end;
$$;
create trigger family_coach_all_on after insert or update of coach_id on public.family
  for each row execute function public.family_coach_all_on();
update public.profiles set food_logging_off = '{}'
where id in (select coach_id from public.family) and food_logging_off <> '{}';
