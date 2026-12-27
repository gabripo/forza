-- Every section of the app can be turned off for a person by the family coach: more values of
-- `profiles.food_logging_off`.
--   workouts    training: plans, workouts, exercises
--   food        the whole Food section (own, photo_ai, recipes and the two directions go with it)
--   recipes     recipes, menus and the shopping list
--   weight      weigh-ins and the weight history (still there with `all`, where only the weigh-in is left)
--   progress    the Progress section (photos go with it)
--   photos      progress photos
--   learn       lessons and tips
--   challenge   points, the points quiz and the family challenge
--   family      the family page
--   steps       steps and the connection to health apps
-- The app closes the pages. On the server: `food` blocks food logging in every direction like `all`, and the
-- food-estimate function refuses the AI of what is off. Nothing is deleted, and data from other apps keeps coming in,
-- except meals.

alter table public.profiles drop constraint if exists profiles_food_logging_off_check;
alter table public.profiles add constraint profiles_food_logging_off_check
  check (food_logging_off <@ array['all', 'workouts', 'food', 'own', 'photo_ai', 'recipes', 'to_others', 'from_others',
    'weight', 'progress', 'photos', 'learn', 'challenge', 'family', 'steps']);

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
      then p.id = p_owner and p.food_logging_off && array['own', 'food', 'all']
      else (p.id = (select auth.uid()) and p.food_logging_off && array['to_others', 'food', 'all'])
        or (p.id = p_owner and p.food_logging_off && array['from_others', 'food', 'all']) end);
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
  if p_direction is null or p_on is null or p_direction not in ('all', 'workouts', 'food', 'own', 'photo_ai', 'recipes',
      'to_others', 'from_others', 'weight', 'progress', 'photos', 'learn', 'challenge', 'family', 'steps') then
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
